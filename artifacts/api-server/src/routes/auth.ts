import { Router, type IRouter } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod/v4";
import { eq } from "drizzle-orm";
import crypto from "node:crypto";
import { ReplitConnectors } from "@replit/connectors-sdk";
import { db, usersTable } from "@workspace/db";
import {
  hashPassword,
  verifyPassword,
  signToken,
  requireAuth,
  requireAdmin,
  AUTH_COOKIE,
  AUTH_COOKIE_MAX_AGE_MS,
} from "../lib/auth";

const router: IRouter = Router();
const connectors = new ReplitConnectors();
const RECOVERY_MESSAGE =
  "If an active account exists for that email, a temporary password has been sent.";

// Brute-force protection: 10 login attempts per IP per 15 minutes.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many login attempts, try again later" },
});

const LoginBody = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

router.post("/auth/login", loginLimiter, async (req, res): Promise<void> => {
  const parsed = LoginBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "email and password are required" });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.email, email));

  const valid =
    user && user.active
      ? await verifyPassword(parsed.data.password, user.passwordHash)
      : false;

  if (!user || !valid) {
    res.status(401).json({ error: "Invalid email or password" });
    return;
  }

  if (
    user.mustChangePassword &&
    user.temporaryPasswordExpiresAt &&
    user.temporaryPasswordExpiresAt.getTime() < Date.now()
  ) {
    res.status(401).json({ error: "Temporary password expired. Request a new one." });
    return;
  }

  const token = signToken({ id: user.id, email: user.email, role: user.role });
  // httpOnly cookie for browser clients (lets <img> tags load protected
  // photos); mobile clients use the token from the JSON body instead.
  res.cookie(AUTH_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV !== "development",
    sameSite: "lax",
    maxAge: AUTH_COOKIE_MAX_AGE_MS,
  });
  res.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
    },
  });
});

const ForgotPasswordBody = z.object({ email: z.string().email() });
const recoveryLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many recovery requests. Try again later." },
});

router.post(
  "/auth/forgot-password",
  recoveryLimiter,
  async (req, res): Promise<void> => {
    const parsed = ForgotPasswordBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(200).json({ message: RECOVERY_MESSAGE });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const [user] = await db.select().from(usersTable).where(eq(usersTable.email, email));
    if (!user || !user.active) {
      res.status(200).json({ message: RECOVERY_MESSAGE });
      return;
    }

    const temporaryPassword = crypto.randomBytes(9).toString("base64url");
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    const passwordHash = await hashPassword(temporaryPassword);

    try {
      const emailResponse = await connectors.proxy("resend", "/emails", {
        method: "POST",
        body: JSON.stringify({
          from: "Bridge Monkey <onboarding@resend.dev>",
          to: [user.email],
          subject: "Your temporary Bridge Monkey password",
          html: `<p>A password recovery request was made for your Bridge Monkey account.</p><p>Your temporary password is:</p><p style="font-size:20px;font-weight:bold;letter-spacing:1px">${temporaryPassword}</p><p>It expires in 30 minutes. Sign in with it and choose a new password immediately.</p><p>If you did not request this, contact your administrator.</p>`,
        }),
        headers: { "Content-Type": "application/json" },
      });
      if (!emailResponse.ok) {
        const providerMessage = await emailResponse.text();
        req.log.error(
          { status: emailResponse.status, providerMessage },
          "Resend rejected recovery email",
        );
        res.status(503).json({ error: "Recovery email could not be sent. Try again shortly." });
        return;
      }
    } catch (error) {
      req.log.error({ err: error }, "Failed to send recovery email");
      res.status(503).json({ error: "Recovery email could not be sent. Try again shortly." });
      return;
    }

    await db
      .update(usersTable)
      .set({
        passwordHash,
        mustChangePassword: true,
        temporaryPasswordExpiresAt: expiresAt,
        updatedAt: new Date(),
      })
      .where(eq(usersTable.id, user.id));

    res.status(200).json({ message: RECOVERY_MESSAGE });
  },
);

router.get("/auth/me", requireAuth, async (req, res): Promise<void> => {
  res.json({ user: req.user });
});

router.post("/auth/logout", (_req, res): void => {
  res.clearCookie(AUTH_COOKIE);
  res.json({ ok: true });
});

const ChangePasswordBody = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8),
});

router.post(
  "/auth/change-password",
  requireAuth,
  async (req, res): Promise<void> => {
    const parsed = ChangePasswordBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "newPassword must be at least 8 characters" });
      return;
    }

    const [user] = await db
      .select()
      .from(usersTable)
      .where(eq(usersTable.id, req.user!.id));

    if (!user || !(await verifyPassword(parsed.data.currentPassword, user.passwordHash))) {
      res.status(401).json({ error: "Current password is incorrect" });
      return;
    }

    await db
      .update(usersTable)
      .set({
        passwordHash: await hashPassword(parsed.data.newPassword),
        mustChangePassword: false,
        temporaryPasswordExpiresAt: null,
        updatedAt: new Date(),
      })
      .where(eq(usersTable.id, user.id));

    res.json({ ok: true });
  },
);

// ---- Admin-only user management ----

const CreateUserBody = z.object({
  email: z.string().email(),
  name: z.string().default(""),
  password: z.string().min(8),
  role: z.enum(["admin", "inspector"]).default("inspector"),
});

router.post(
  "/auth/users",
  requireAuth,
  requireAdmin,
  async (req, res): Promise<void> => {
    const parsed = CreateUserBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const [existing] = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(eq(usersTable.email, email));
    if (existing) {
      res.status(409).json({ error: "A user with that email already exists" });
      return;
    }

    const [user] = await db
      .insert(usersTable)
      .values({
        email,
        name: parsed.data.name,
        passwordHash: await hashPassword(parsed.data.password),
        role: parsed.data.role,
      })
      .returning();

    res.status(201).json({
      user: { id: user.id, email: user.email, name: user.name, role: user.role, active: user.active },
    });
  },
);

router.get(
  "/auth/users",
  requireAuth,
  requireAdmin,
  async (_req, res): Promise<void> => {
    const users = await db
      .select({
        id: usersTable.id,
        email: usersTable.email,
        name: usersTable.name,
        role: usersTable.role,
        active: usersTable.active,
        createdAt: usersTable.createdAt,
      })
      .from(usersTable);
    res.json({ users });
  },
);

const UpdateUserBody = z.object({
  name: z.string().optional(),
  role: z.enum(["admin", "inspector"]).optional(),
  active: z.boolean().optional(),
  password: z.string().min(8).optional(),
});

router.patch(
  "/auth/users/:id",
  requireAuth,
  requireAdmin,
  async (req, res): Promise<void> => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      res.status(400).json({ error: "Invalid user id" });
      return;
    }

    const parsed = UpdateUserBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }

    // Prevent an admin from locking themselves out.
    if (id === req.user!.id && (parsed.data.active === false || parsed.data.role === "inspector")) {
      res.status(400).json({ error: "You cannot deactivate or demote your own account" });
      return;
    }

    const updates: Record<string, unknown> = { updatedAt: new Date() };
    if (parsed.data.name !== undefined) updates.name = parsed.data.name;
    if (parsed.data.role !== undefined) updates.role = parsed.data.role;
    if (parsed.data.active !== undefined) updates.active = parsed.data.active;
    if (parsed.data.password !== undefined) {
      updates.passwordHash = await hashPassword(parsed.data.password);
    }

    const [user] = await db
      .update(usersTable)
      .set(updates)
      .where(eq(usersTable.id, id))
      .returning();

    if (!user) {
      res.status(404).json({ error: "User not found" });
      return;
    }

    res.json({
      user: { id: user.id, email: user.email, name: user.name, role: user.role, active: user.active },
    });
  },
);

export default router;

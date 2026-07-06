import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db, usersTable } from "@workspace/db";
import { logger } from "./logger";

const TOKEN_TTL = "30d";
export const AUTH_COOKIE = "auth_token";
export const AUTH_COOKIE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const BCRYPT_ROUNDS = 12;

export interface AuthUser {
  id: number;
  email: string;
  role: string;
}

// Express request augmented with the authenticated user. Uses the global
// Express namespace (works under pnpm's isolated node_modules, where
// augmenting "express-serve-static-core" fails to resolve).
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error(
      "JWT_SECRET environment variable must be set (min 16 chars). " +
        "Generate one with: openssl rand -hex 32",
    );
  }
  return secret;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(
  password: string,
  hash: string,
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function signToken(user: AuthUser): string {
  return jwt.sign(
    { sub: String(user.id), email: user.email, role: user.role },
    getJwtSecret(),
    { expiresIn: TOKEN_TTL },
  );
}

/**
 * Require a valid Bearer token on the request. On success, attaches
 * `req.user` ({ id, email, role }) after confirming the account still
 * exists and is active — so deactivating a user revokes access even
 * for tokens that haven't expired yet.
 */
export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  // Mobile clients send a Bearer token; the web app uses an httpOnly
  // session cookie (set at login) so <img> tags can load protected photos.
  const header = req.headers.authorization;
  const bearer = header?.startsWith("Bearer ") ? header.slice(7) : null;
  const cookieToken =
    (req as Request & { cookies?: Record<string, string> }).cookies?.[
      AUTH_COOKIE
    ] ?? null;
  const token = bearer ?? cookieToken;

  if (!token) {
    res.status(401).json({ error: "Authentication required" });
    return;
  }

  let payload: jwt.JwtPayload;
  try {
    payload = jwt.verify(token, getJwtSecret()) as jwt.JwtPayload;
  } catch {
    res.status(401).json({ error: "Invalid or expired token" });
    return;
  }

  const userId = Number(payload.sub);
  if (!Number.isInteger(userId)) {
    res.status(401).json({ error: "Invalid or expired token" });
    return;
  }

  const [user] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.id, userId));

  if (!user || !user.active) {
    res.status(401).json({ error: "Account not found or deactivated" });
    return;
  }

  req.user = { id: user.id, email: user.email, role: user.role };
  next();
}

export function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (req.user?.role !== "admin") {
    res.status(403).json({ error: "Admin access required" });
    return;
  }
  next();
}

/**
 * Seed the initial admin account from ADMIN_EMAIL / ADMIN_PASSWORD env vars.
 * Runs once at boot; no-ops if any user already exists.
 */
export async function ensureAdminSeeded(): Promise<void> {
  const existing = await db.select({ id: usersTable.id }).from(usersTable).limit(1);
  if (existing.length > 0) return;

  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;

  if (!email || !password) {
    logger.warn(
      "No users exist and ADMIN_EMAIL/ADMIN_PASSWORD are not set — " +
        "nobody can log in until they are configured and the server restarts.",
    );
    return;
  }
  if (password.length < 8) {
    throw new Error("ADMIN_PASSWORD must be at least 8 characters.");
  }

  await db.insert(usersTable).values({
    email,
    name: "Administrator",
    passwordHash: await hashPassword(password),
    role: "admin",
  });
  logger.info({ email }, "Seeded initial admin account");
}

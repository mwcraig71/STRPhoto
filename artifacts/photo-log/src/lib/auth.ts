export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: string;
  mustChangePassword: boolean;
}

export async function requestPasswordRecovery(email: string): Promise<string> {
  const res = await fetch("/api/auth/forgot-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: email.trim() }),
  });
  const body = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
  if (!res.ok) throw new Error(body.error || "Recovery email could not be sent");
  return body.message || "Check your email for a temporary password.";
}

export async function changePassword(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  const res = await fetch("/api/auth/change-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(body.error || "Password could not be changed");
}

/**
 * Web auth is cookie-based: POST /api/auth/login sets an httpOnly cookie
 * that the browser sends on every same-origin request — including <img>
 * tags loading protected photos. No token is stored in JS.
 */

export async function login(email: string, password: string): Promise<AuthUser> {
  const res = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: email.trim(), password }),
  });
  if (!res.ok) {
    let message = "Login failed";
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // keep default
    }
    throw new Error(message);
  }
  const data = (await res.json()) as { user: AuthUser };
  return data.user;
}

export async function logout(): Promise<void> {
  try {
    await fetch("/api/auth/logout", { method: "POST" });
  } catch {
    // best-effort — cookie may already be gone
  }
}

/**
 * Check the current session.
 *  - "in":      valid cookie
 *  - "out":     server said 401 — must log in
 *  - "offline": network failure — keep the user in so offline mode works;
 *               the server re-checks when connectivity returns.
 */
export async function checkSession(): Promise<"in" | "out" | "offline"> {
  try {
    const res = await fetch("/api/auth/me");
    if (res.ok) return "in";
    if (res.status === 401) return "out";
    return "offline";
  } catch {
    return "offline";
  }
}

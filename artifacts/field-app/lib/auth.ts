import AsyncStorage from "@react-native-async-storage/async-storage";

const TOKEN_KEY = "@bridge_field/auth_token";
const USER_KEY = "@bridge_field/auth_user";

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: string;
  mustChangePassword: boolean;
}

const BASE = `https://${process.env.EXPO_PUBLIC_DOMAIN}`;

let cachedToken: string | null | undefined;

/** Load the stored auth token (cached in memory after first read). */
export async function getToken(): Promise<string | null> {
  if (cachedToken !== undefined) return cachedToken;
  try {
    // Prefer SecureStore (Keychain/Keystore) when available; fall back to
    // AsyncStorage on web or if the native module is missing.
    const SecureStore = await import("expo-secure-store");
    cachedToken = await SecureStore.getItemAsync("bridge_field_auth_token");
    if (cachedToken) return cachedToken;
  } catch {
    // fall through to AsyncStorage
  }
  try {
    cachedToken = await AsyncStorage.getItem(TOKEN_KEY);
  } catch {
    cachedToken = null;
  }
  return cachedToken;
}

async function storeToken(token: string | null): Promise<void> {
  cachedToken = token;
  try {
    const SecureStore = await import("expo-secure-store");
    if (token) {
      await SecureStore.setItemAsync("bridge_field_auth_token", token);
    } else {
      await SecureStore.deleteItemAsync("bridge_field_auth_token");
    }
    await AsyncStorage.removeItem(TOKEN_KEY); // clean any old fallback copy
    return;
  } catch {
    // SecureStore unavailable — AsyncStorage fallback
  }
  if (token) {
    await AsyncStorage.setItem(TOKEN_KEY, token);
  } else {
    await AsyncStorage.removeItem(TOKEN_KEY);
  }
}

export async function getStoredUser(): Promise<AuthUser | null> {
  try {
    const raw = await AsyncStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

export async function login(email: string, password: string): Promise<AuthUser> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: email.trim(), password }),
    });
  } catch {
    throw new Error(
      "Could not reach the server. Check that you are connected to the internet and try again."
    );
  }
  if (!res.ok) {
    let message = "Login failed. Please try again.";
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // keep default message
    }
    throw new Error(message);
  }
  const data = (await res.json()) as { token: string; user: AuthUser };
  await storeToken(data.token);
  await AsyncStorage.setItem(USER_KEY, JSON.stringify(data.user));
  return data.user;
}

export async function requestPasswordRecovery(email: string): Promise<string> {
  const res = await fetch(`${BASE}/api/auth/forgot-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: email.trim() }),
  });
  const body = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
  if (!res.ok) throw new Error(body.error || "Recovery email could not be sent");
  return body.message || "Check your email for a temporary password.";
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const token = await getToken();
  const res = await fetch(`${BASE}/api/auth/change-password`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(body.error || "Password could not be changed");
}

export async function logout(): Promise<void> {
  await storeToken(null);
  await AsyncStorage.removeItem(USER_KEY);
}

export async function isLoggedIn(): Promise<boolean> {
  return (await getToken()) != null;
}

/** Authorization header object for raw fetch / Image sources. Empty when logged out. */
export async function authHeaders(): Promise<Record<string, string>> {
  const token = await getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/**
 * Synchronous variants for render-time use (e.g. <Image> headers).
 * Valid once getToken() has resolved at least once — the auth gate in
 * _layout.tsx guarantees that before the app renders.
 */
export function getTokenSync(): string | null {
  return cachedToken ?? null;
}

export function authHeadersSync(): Record<string, string> {
  return cachedToken ? { Authorization: `Bearer ${cachedToken}` } : {};
}

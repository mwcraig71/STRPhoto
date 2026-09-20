import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { getToken, getStoredUser, login as apiLogin, logout as apiLogout, type AuthUser } from "@/lib/auth";

interface AuthContextValue {
  /** True once the stored token has been loaded (app can render). */
  ready: boolean;
  /** True when a token is present. Offline counts as signed in — the field
   *  app must keep working with no service; the server re-checks on sync. */
  signedIn: boolean;
  user: AuthUser | null;
  signIn: (email: string, password: string) => Promise<AuthUser>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  ready: false,
  signedIn: false,
  user: null,
  signIn: async () => {
    throw new Error("Auth provider is not ready");
  },
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    (async () => {
      const token = await getToken();
      if (token) {
        setSignedIn(true);
        setUser(await getStoredUser());
      }
      setReady(true);
    })();
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const u = await apiLogin(email, password);
    setUser(u);
    setSignedIn(!u.mustChangePassword);
    return u;
  }, []);

  const signOut = useCallback(async () => {
    await apiLogout();
    setUser(null);
    setSignedIn(false);
  }, []);

  return (
    <AuthContext.Provider value={{ ready, signedIn, user, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

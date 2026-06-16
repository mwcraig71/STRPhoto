import React, { createContext, useContext, useState } from "react";
import { Platform } from "react-native";
import { initDb } from "@/lib/db";

const DbContext = createContext<{ ready: boolean }>({ ready: false });

export function DbProvider({ children }: { children: React.ReactNode }) {
  // Run initDb() synchronously in the lazy initializer so the DB is always
  // ready before any child renders — including after a hot-reload that resets
  // the module-level `_db` variable back to null while React preserves state.
  const [ready] = useState<boolean>(() => {
    if (Platform.OS === "web") return true;
    initDb();
    return true;
  });

  return <DbContext.Provider value={{ ready }}>{children}</DbContext.Provider>;
}

export function useDb() {
  return useContext(DbContext);
}

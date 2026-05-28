import React, { createContext, useContext, useEffect, useState } from "react";
import { Platform } from "react-native";
import { initDb } from "@/lib/db";

const DbContext = createContext<{ ready: boolean }>({ ready: false });

export function DbProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(Platform.OS === "web");

  useEffect(() => {
    if (Platform.OS === "web") return;
    initDb();
    setReady(true);
  }, []);

  return <DbContext.Provider value={{ ready }}>{children}</DbContext.Provider>;
}

export function useDb() {
  return useContext(DbContext);
}

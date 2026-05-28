import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import NetInfo from "@react-native-community/netinfo";
import { pullLogs, flushQueue } from "@/lib/sync";
import { getPendingCount } from "@/lib/syncQueue";
import { useDb } from "@/context/DbContext";

interface SyncContextValue {
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  lastSyncAt: Date | null;
  lastError: string | null;
  triggerSync: () => void;
}

const SyncContext = createContext<SyncContextValue>({
  isOnline: true,
  isSyncing: false,
  pendingCount: 0,
  lastSyncAt: null,
  lastError: null,
  triggerSync: () => {},
});

export function SyncProvider({ children }: { children: React.ReactNode }) {
  const { ready } = useDb();
  const [isOnline, setIsOnline] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [lastSyncAt, setLastSyncAt] = useState<Date | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const syncingRef = useRef(false);

  const refreshPending = useCallback(() => {
    if (!ready) return;
    setPendingCount(getPendingCount());
  }, [ready]);

  const doSync = useCallback(async () => {
    if (!ready) return;
    if (syncingRef.current) return;
    syncingRef.current = true;
    setIsSyncing(true);
    setLastError(null);
    try {
      await pullLogs();
      await flushQueue();
      setLastSyncAt(new Date());
    } catch (err) {
      setLastError(String(err));
    } finally {
      syncingRef.current = false;
      setIsSyncing(false);
      refreshPending();
    }
  }, [ready, refreshPending]);

  const triggerSync = useCallback(() => {
    if (isOnline) doSync();
  }, [isOnline, doSync]);

  useEffect(() => {
    const unsub = NetInfo.addEventListener((state) => {
      const online = !!(state.isConnected && state.isInternetReachable !== false);
      setIsOnline(online);
      if (online) doSync();
    });
    return () => unsub();
  }, [doSync]);

  useEffect(() => {
    if (!ready) return;
    refreshPending();
    doSync();
    const interval = setInterval(() => {
      refreshPending();
      if (isOnline) doSync();
    }, 30_000);
    return () => clearInterval(interval);
  }, [ready]);

  return (
    <SyncContext.Provider value={{ isOnline, isSyncing, pendingCount, lastSyncAt, lastError, triggerSync }}>
      {children}
    </SyncContext.Provider>
  );
}

export function useSyncContext() {
  return useContext(SyncContext);
}

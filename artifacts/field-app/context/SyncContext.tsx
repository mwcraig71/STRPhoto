import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import NetInfo from "@react-native-community/netinfo";
import { pullLogs, pullTemplates, flushQueue, type SyncOptions } from "@/lib/sync";
import { getPendingCount, getPendingBridgeCount } from "@/lib/syncQueue";
import { getLogCount } from "@/lib/logsDb";
import { useDb } from "@/context/DbContext";

interface SyncContextValue {
  isOnline: boolean;
  isSyncing: boolean;
  /** Total number of queued sync operations (used for any-pending checks). */
  pendingCount: number;
  /** Number of distinct bridges (unique structure IDs) with pending ops. */
  pendingBridgeCount: number;
  lastSyncAt: Date | null;
  lastError: string | null;
  /**
   * Increments each time a `pullTemplates()` call completes (startup or manual
   * sync). Consumers that display the template list can add this to their
   * effect deps to re-read the SQLite templates table after any pull finishes.
   */
  templatesVersion: number;
  /** Manual sync only — nothing leaves the device until this is called. */
  triggerSync: (opts?: SyncOptions) => void;
  refreshPending: () => void;
}

const SyncContext = createContext<SyncContextValue>({
  isOnline: true,
  isSyncing: false,
  pendingCount: 0,
  pendingBridgeCount: 0,
  lastSyncAt: null,
  lastError: null,
  templatesVersion: 0,
  triggerSync: () => {},
  refreshPending: () => {},
});

export function SyncProvider({ children }: { children: React.ReactNode }) {
  const { ready } = useDb();
  const [isOnline, setIsOnline] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingCount, setPendingCount] = useState(0);
  const [pendingBridgeCount, setPendingBridgeCount] = useState(0);
  const [lastSyncAt, setLastSyncAt] = useState<Date | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [templatesVersion, setTemplatesVersion] = useState(0);
  const syncingRef = useRef(false);

  const refreshPending = useCallback(() => {
    if (!ready) return;
    setPendingCount(getPendingCount());
    setPendingBridgeCount(getPendingBridgeCount());
  }, [ready]);

  const doSync = useCallback(
    async (opts?: SyncOptions) => {
      if (!ready) return;
      if (syncingRef.current) return;
      syncingRef.current = true;
      setIsSyncing(true);
      setLastError(null);
      try {
        // Pull logs and templates independently so a failure in one (e.g. a
        // bad log payload) doesn't block caching the template entries the
        // picker and log pre-seeding depend on.
        try {
          await pullLogs();
        } catch (err) {
          setLastError(String(err));
        }
        await pullTemplates();
        setTemplatesVersion((v) => v + 1);
        const res = await flushQueue(opts);
        setLastSyncAt(new Date());
        if (res.errors > 0) {
          setLastError(`${res.errors} item${res.errors === 1 ? "" : "s"} failed to sync — tap Sync to retry.`);
        }
      } catch (err) {
        setLastError(String(err));
      } finally {
        syncingRef.current = false;
        setIsSyncing(false);
        refreshPending();
      }
    },
    [ready, refreshPending]
  );

  // Manual sync only. We never auto-sync — field crews often have no service
  // and want to control exactly when (and how much) data is uploaded.
  const triggerSync = useCallback(
    (opts?: SyncOptions) => {
      if (isOnline) doSync(opts);
    },
    [isOnline, doSync]
  );

  // Track connectivity for display only; do NOT trigger sync on reconnect.
  useEffect(() => {
    const unsub = NetInfo.addEventListener((state) => {
      const online = !!(state.isConnected && state.isInternetReachable !== false);
      setIsOnline(online);
    });
    return () => unsub();
  }, []);

  // Silently pull fresh templates on startup the first time the app is online
  // so the local cache stays current without requiring a manual sync.
  const startupTemplatePullDone = useRef(false);
  useEffect(() => {
    if (!ready || !isOnline || startupTemplatePullDone.current) return;
    startupTemplatePullDone.current = true;
    pullTemplates()
      .then(() => setTemplatesVersion((v) => v + 1))
      .catch(() => {});
  }, [ready, isOnline]);

  // Silently pull logs from the server on startup when the local table is
  // empty (e.g. fresh install or reinstall). This restores the user's logs
  // without requiring a manual sync tap.
  const startupLogPullDone = useRef(false);
  useEffect(() => {
    if (!ready || !isOnline || startupLogPullDone.current) return;
    if (getLogCount() > 0) return;
    startupLogPullDone.current = true;
    setIsSyncing(true);
    pullLogs()
      .catch(() => {})
      .finally(() => {
        setIsSyncing(false);
        refreshPending();
      });
  }, [ready, isOnline, refreshPending]);

  // Keep the pending badge fresh, but never sync on a timer.
  useEffect(() => {
    if (!ready) return;
    refreshPending();
    const interval = setInterval(refreshPending, 5_000);
    return () => clearInterval(interval);
  }, [ready, refreshPending]);

  return (
    <SyncContext.Provider
      value={{ isOnline, isSyncing, pendingCount, pendingBridgeCount, lastSyncAt, lastError, templatesVersion, triggerSync, refreshPending }}
    >
      {children}
    </SyncContext.Provider>
  );
}

export function useSyncContext() {
  return useContext(SyncContext);
}

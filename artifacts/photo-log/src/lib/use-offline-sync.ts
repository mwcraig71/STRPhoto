import { useState, useEffect, useRef, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  createPhotoLog,
  createPhotoEntry,
  getListPhotoLogsQueryKey,
  getListPhotoEntriesQueryKey,
  getGetPhotoLogSummaryQueryKey,
  getGetPhotoLogQueryKey,
} from "@workspace/api-client-react";
import {
  getPendingOps,
  getSyncableOps,
  dequeue,
  markAttempt,
  isTempId,
} from "./offline-queue";

/** True when the failure means "we're offline" (retry later, don't count it)
 *  rather than "the server rejected this op" (count toward the retry cap). */
function isTransportError(err: unknown): boolean {
  return !(err instanceof Error && err.name === "ApiError");
}
import { getTemplateEntries } from "./template-store";

// ── Module-level sync-active state so any component can subscribe ─────────────
const syncActiveListeners = new Set<(active: boolean) => void>();
let _isSyncActive = false;

function setSyncActive(active: boolean) {
  _isSyncActive = active;
  syncActiveListeners.forEach((fn) => fn(active));
}

export function useSyncActive(): boolean {
  const [active, setActive] = useState(_isSyncActive);
  useEffect(() => {
    setActive(_isSyncActive);
    syncActiveListeners.add(setActive);
    return () => { syncActiveListeners.delete(setActive); };
  }, []);
  return active;
}

// ── Main sync hook ────────────────────────────────────────────────────────────
export function useOfflineSync(): void {
  const queryClient = useQueryClient();
  const isSyncing = useRef(false);

  const sync = useCallback(async () => {
    if (isSyncing.current) return;
    // Only ops under the retry cap — permanently rejected ops stop retrying.
    const ops = await getSyncableOps();
    if (ops.length === 0) return;
    isSyncing.current = true;
    setSyncActive(true);
    const logIdMap = new Map<number, number>();

    // Index which tempIds still have a pending createLog op so we can
    // detect orphaned createEntry ops whose parent already synced.
    const pendingCreateLogTempIds = new Set(
      ops.filter((o) => o.type === "createLog").map((o) => (o as any).tempId as number)
    );

    try {
      for (const op of ops) {
        try {
        if (op.type === "createLog") {
          const realLog = await createPhotoLog(op.logData);
          logIdMap.set(op.tempId, realLog.id);

          // Use embedded entries snapshot if available, otherwise fall back
          // to reading from the localStorage cache via templateId.
          const entries = op.templateEntries
            ?? (op.templateId ? getTemplateEntries(op.templateId) : []);

          for (let i = 0; i < entries.length; i++) {
            const t = entries[i];
            await createPhotoEntry(realLog.id, {
              sortOrder: i + 1,
              dso: t.sortOrder ?? (i + 1),
              entryType: t.entryType ?? "inventory",
              category: t.category ?? undefined,
              description: t.description ?? undefined,
              looking: t.looking ?? undefined,
              location: t.location ?? undefined,
              fua: t.fua ?? undefined,
              isRequired: t.isRequired ?? undefined,
            });
          }
          await dequeue(op.opId);
        } else if (op.type === "createEntry") {
          if (isTempId(op.logId)) {
            const realLogId = logIdMap.get(op.logId);
            if (realLogId == null) {
              // Parent createLog was already synced in a previous run (not in
              // this batch's logIdMap) and is no longer in the queue. There's
              // no way to recover the correct real logId, so dequeue to unblock
              // rather than loop forever.
              if (!pendingCreateLogTempIds.has(op.logId)) {
                console.warn(
                  "[offline-sync] Dropping orphaned createEntry — parent log already synced, real logId unknown.",
                  op
                );
                await dequeue(op.opId);
              }
              // If the parent IS still pending (will be processed later this
              // run), skip for now — it will be processed in order next time.
              continue;
            }
            await createPhotoEntry(realLogId, op.entryData);
            await dequeue(op.opId);
          } else {
            // Real logId — entry added to an already-synced log while offline.
            await createPhotoEntry(op.logId, op.entryData);
            await dequeue(op.opId);
          }
        }
        } catch (err) {
          // Truly offline → abort the pass; every remaining op would fail the
          // same way and we don't want to burn their retry budgets.
          if (isTransportError(err)) throw err;
          // Server rejected the op (4xx/5xx) → count the attempt and move on
          // so one poison op doesn't block the rest of the queue.
          console.warn("[offline-sync] Op rejected by server:", op.opId, err);
          await markAttempt(op.opId, err instanceof Error ? err.message : String(err));
        }
      }

      queryClient.invalidateQueries({ queryKey: getListPhotoLogsQueryKey() });
      for (const [, realLogId] of logIdMap) {
        queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(realLogId) });
        queryClient.invalidateQueries({ queryKey: getGetPhotoLogQueryKey(realLogId) });
        queryClient.invalidateQueries({ queryKey: getGetPhotoLogSummaryQueryKey(realLogId) });
      }

      if (logIdMap.size > 0) {
        window.dispatchEvent(
          new CustomEvent("offline-sync-complete", {
            detail: { logIdMap: Object.fromEntries(logIdMap) },
          })
        );
      }
    } catch (err) {
      console.warn("[offline-sync] Sync error:", err);
    } finally {
      isSyncing.current = false;
      setSyncActive(false);
    }
  }, [queryClient]);

  // Trigger on reconnect
  useEffect(() => {
    const handleOnline = () => sync();
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [sync]);

  // Trigger on mount if already online
  useEffect(() => {
    if (navigator.onLine) sync();
  }, [sync]);

  // Periodic retry every 30 s while online and ops are pending
  useEffect(() => {
    const id = setInterval(async () => {
      if (!navigator.onLine) return;
      const ops = await getPendingOps();
      if (ops.length > 0) sync();
    }, 30_000);
    return () => clearInterval(id);
  }, [sync]);

  // Manual retry via custom event (dispatched by the banner's Retry button)
  useEffect(() => {
    const handler = () => { if (navigator.onLine) sync(); };
    window.addEventListener("offline-sync-retry", handler);
    return () => window.removeEventListener("offline-sync-retry", handler);
  }, [sync]);
}

// ── Pending count hook ────────────────────────────────────────────────────────
export function usePendingOpsCount(): number {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let mounted = true;
    const refresh = async () => {
      const ops = await getPendingOps();
      if (mounted) setCount(ops.length);
    };
    refresh();
    const handler = () => refresh();
    window.addEventListener("offline-queue-changed", handler);
    return () => {
      mounted = false;
      window.removeEventListener("offline-queue-changed", handler);
    };
  }, []);

  return count;
}

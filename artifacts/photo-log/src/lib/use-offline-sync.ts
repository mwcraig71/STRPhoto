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
  dequeue,
  isTempId,
} from "./offline-queue";
import { getTemplateEntries } from "./template-store";

export function useOfflineSync(): void {
  const queryClient = useQueryClient();
  const isSyncing = useRef(false);

  const sync = useCallback(async () => {
    if (isSyncing.current) return;
    const ops = await getPendingOps();
    if (ops.length === 0) return;
    isSyncing.current = true;
    const logIdMap = new Map<number, number>();

    try {
      for (const op of ops) {
        if (op.type === "createLog") {
          const realLog = await createPhotoLog({ data: op.logData });
          logIdMap.set(op.tempId, realLog.id);
          if (op.templateId) {
            const entries = getTemplateEntries(op.templateId);
            for (let i = 0; i < entries.length; i++) {
              const t = entries[i];
              await createPhotoEntry({
                logId: realLog.id,
                data: {
                  sortOrder: i + 1,
                  dso: t.sortOrder ?? (i + 1),
                  entryType: t.entryType ?? "inventory",
                  category: t.category ?? undefined,
                  description: t.description ?? undefined,
                  looking: t.looking ?? undefined,
                  location: t.location ?? undefined,
                  fua: t.fua ?? undefined,
                  isRequired: t.isRequired ?? undefined,
                },
              });
            }
          }
          await dequeue(op.opId);
        } else if (op.type === "createEntry") {
          const realLogId = isTempId(op.logId)
            ? logIdMap.get(op.logId)
            : op.logId;
          if (realLogId == null) continue;
          await createPhotoEntry({ logId: realLogId, data: op.entryData });
          await dequeue(op.opId);
        }
      }

      queryClient.invalidateQueries({ queryKey: getListPhotoLogsQueryKey() });
      for (const [, realLogId] of logIdMap) {
        queryClient.invalidateQueries({
          queryKey: getListPhotoEntriesQueryKey(realLogId),
        });
        queryClient.invalidateQueries({
          queryKey: getGetPhotoLogQueryKey(realLogId),
        });
        queryClient.invalidateQueries({
          queryKey: getGetPhotoLogSummaryQueryKey(realLogId),
        });
      }

      if (logIdMap.size > 0) {
        window.dispatchEvent(
          new CustomEvent("offline-sync-complete", {
            detail: { logIdMap: Object.fromEntries(logIdMap) },
          })
        );
      }
    } catch (err) {
      console.warn("Offline sync error:", err);
    } finally {
      isSyncing.current = false;
    }
  }, [queryClient]);

  useEffect(() => {
    const handleOnline = () => sync();
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [sync]);

  useEffect(() => {
    if (navigator.onLine) sync();
  }, [sync]);
}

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

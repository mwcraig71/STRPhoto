import { useCallback, useEffect, useState } from "react";
import { getLogs, getLog, getEntries, createLog, updateLog, deleteLog, LocalLog, LocalEntry } from "@/lib/logsDb";
import { useSyncContext } from "@/context/SyncContext";
import { useDb } from "@/context/DbContext";

export function useLogs() {
  const { ready } = useDb();
  const [logs, setLogs] = useState<LocalLog[]>([]);
  const { isSyncing } = useSyncContext();

  const refresh = useCallback(() => {
    if (!ready) return;
    setLogs(getLogs());
  }, [ready]);

  useEffect(() => {
    refresh();
  }, [refresh, isSyncing]);

  const addLog = useCallback(
    (data: { title?: string; state?: string; structure_id?: string; team?: string; date?: string }) => {
      const log = createLog(data);
      refresh();
      return log;
    },
    [refresh]
  );

  const editLog = useCallback(
    (id: string, data: Partial<Pick<LocalLog, "title" | "state" | "structure_id" | "team" | "date">>) => {
      updateLog(id, data);
      refresh();
    },
    [refresh]
  );

  const removeLog = useCallback(
    (id: string) => {
      deleteLog(id);
      refresh();
    },
    [refresh]
  );

  return { logs, refresh, addLog, editLog, removeLog };
}

export function useLog(id: string) {
  const { ready } = useDb();
  const [log, setLog] = useState<LocalLog | null>(null);
  const [entries, setEntries] = useState<LocalEntry[]>([]);
  const { isSyncing } = useSyncContext();

  const refresh = useCallback(() => {
    if (!ready) return;
    setLog(getLog(id));
    setEntries(getEntries(id));
  }, [id, ready]);

  useEffect(() => {
    refresh();
  }, [refresh, isSyncing]);

  return { log, entries, refresh };
}

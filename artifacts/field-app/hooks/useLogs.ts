import { useCallback, useEffect, useState } from "react";
import { getLogs, getLog, getEntries, createLog, updateLog, LocalLog, LocalEntry } from "@/lib/logsDb";
import { useSyncContext } from "@/context/SyncContext";

export function useLogs() {
  const [logs, setLogs] = useState<LocalLog[]>([]);
  const { isSyncing } = useSyncContext();

  const refresh = useCallback(() => {
    setLogs(getLogs());
  }, []);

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

  return { logs, refresh, addLog, editLog };
}

export function useLog(id: string) {
  const [log, setLog] = useState<LocalLog | null>(null);
  const [entries, setEntries] = useState<LocalEntry[]>([]);
  const { isSyncing } = useSyncContext();

  const refresh = useCallback(() => {
    setLog(getLog(id));
    setEntries(getEntries(id));
  }, [id]);

  useEffect(() => {
    refresh();
  }, [refresh, isSyncing]);

  return { log, entries, refresh };
}

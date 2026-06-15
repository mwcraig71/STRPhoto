import { useCallback, useState } from "react";
import { Platform } from "react-native";
import { getRewritePrompt } from "@/lib/rewritePrompt";
import { enqueue } from "@/lib/syncQueue";
import { useSyncContext } from "@/context/SyncContext";

const BASE = `https://${process.env.EXPO_PUBLIC_DOMAIN}`;

/**
 * Hook that sends the current description (+ optional location/direction) to the
 * server's /api/rewrite-description endpoint. On success it replaces the
 * description text immediately via `onResult` (one-tap behavior) — no preview or
 * confirmation step.
 *
 * When offline, the rewrite request is queued in the sync queue so it is
 * processed the next time the inspector taps Sync. The entry row shows a
 * "Pending AI rewrite" badge until the queue is flushed.
 *
 * Usage:
 *   const rewriter = useRewriteDescription((text) => setDescription(text));
 *   rewriter.rewrite(description, location, looking, entryLocalId)
 *   rewriter.isLoading      — true while waiting for the online rewrite
 *   rewriter.isQueued       — true when the rewrite was queued for offline sync
 *   rewriter.reset()        — clears queued/error state (e.g. on sheet close)
 */
export function useRewriteDescription(onResult: (text: string) => void) {
  const { isOnline } = useSyncContext();
  const [isLoading, setIsLoading] = useState(false);
  const [isQueued, setIsQueued] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const rewrite = useCallback(
    async (
      description: string,
      location?: string,
      looking?: string,
      entryLocalId?: string
    ) => {
      if (!description.trim()) return;
      setErrorMsg(null);
      setIsQueued(false);

      // ── Offline path ──────────────────────────────────────────────────────
      if (!isOnline && Platform.OS !== "web") {
        if (!entryLocalId) {
          setErrorMsg("Cannot queue rewrite — entry not yet saved.");
          return;
        }
        try {
          const prompt = await getRewritePrompt();
          enqueue("rewrite_description", {
            entryLocalId,
            description,
            location: location || null,
            looking: looking || null,
            prompt,
          });
          setIsQueued(true);
        } catch {
          setErrorMsg("Failed to queue rewrite — please try again.");
        }
        return;
      }

      // ── Online path ───────────────────────────────────────────────────────
      setIsLoading(true);
      try {
        const prompt = await getRewritePrompt();

        const res = await fetch(`${BASE}/api/rewrite-description`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            description,
            location: location || undefined,
            looking: looking || undefined,
            prompt,
          }),
        });

        if (!res.ok) throw new Error(`Server error ${res.status}`);

        const data = (await res.json()) as { rewritten?: string };
        const text = data.rewritten?.trim() ?? "";
        if (text) onResult(text);
      } catch {
        setErrorMsg("Rewrite failed — please try again.");
      } finally {
        setIsLoading(false);
      }
    },
    [isOnline, onResult]
  );

  const reset = useCallback(() => {
    setIsQueued(false);
    setErrorMsg(null);
  }, []);

  return { isLoading, isQueued, errorMsg, rewrite, reset };
}

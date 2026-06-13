import { useCallback, useState } from "react";
import { Platform } from "react-native";
import { getRewritePrompt } from "@/lib/rewritePrompt";
import { enqueue } from "@/lib/syncQueue";
import { useSyncContext } from "@/context/SyncContext";

const BASE = `https://${process.env.EXPO_PUBLIC_DOMAIN}`;

/**
 * Hook that sends the current description (+ optional location/direction) to the
 * server's /api/rewrite-description endpoint and surfaces the result as
 * `pendingText` for the caller to preview before committing.
 *
 * When offline, the rewrite request is queued in the sync queue so it is
 * processed the next time the inspector taps Sync. The entry row shows a
 * "Pending AI rewrite" badge until the queue is flushed.
 *
 * Usage:
 *   const rewriter = useRewriteDescription((text) => setDescription(text));
 *   rewriter.rewrite(description, location, looking, entryLocalId)
 *   rewriter.pendingText    — non-null when a preview is ready (online path)
 *   rewriter.isQueued       — true when the rewrite was queued for offline sync
 *   rewriter.accept()       — replaces description with preview
 *   rewriter.discard()      — throws away the preview
 */
export function useRewriteDescription(onResult: (text: string) => void) {
  const { isOnline } = useSyncContext();
  const [isLoading, setIsLoading] = useState(false);
  const [isQueued, setIsQueued] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [pendingText, setPendingText] = useState<string | null>(null);

  const rewrite = useCallback(
    async (
      description: string,
      location?: string,
      looking?: string,
      entryLocalId?: string
    ) => {
      if (!description.trim()) return;
      setErrorMsg(null);
      setPendingText(null);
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
        if (text) setPendingText(text);
      } catch {
        setErrorMsg("Rewrite failed — please try again.");
      } finally {
        setIsLoading(false);
      }
    },
    [isOnline]
  );

  const accept = useCallback((overrideText?: string) => {
    const text = overrideText ?? pendingText;
    if (text) {
      onResult(text);
      setPendingText(null);
    }
  }, [pendingText, onResult]);

  const discard = useCallback(() => {
    setPendingText(null);
    setIsQueued(false);
  }, []);

  return { isLoading, isQueued, errorMsg, pendingText, rewrite, accept, discard };
}

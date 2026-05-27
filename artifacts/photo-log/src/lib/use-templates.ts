import { useEffect } from "react";
import { useListTemplates, getListTemplatesQueryKey } from "@workspace/api-client-react";
import type { Template } from "@workspace/api-client-react";
import { syncTemplatesCache } from "./template-store";
import { useQueryClient } from "@tanstack/react-query";

export type { Template };

/**
 * Fetches all templates from the server and keeps localStorage in sync
 * so offline/sync code can access templates synchronously via getTemplateEntries().
 */
export function useTemplates() {
  const query = useListTemplates({
    query: {
      staleTime: 0,
      gcTime: 1000 * 60 * 60,
      refetchOnWindowFocus: true,
    },
  });

  useEffect(() => {
    if (query.data) {
      syncTemplatesCache(query.data);
    }
  }, [query.data]);

  return query;
}

/**
 * Returns entries for a specific template from the fetched data.
 * Falls back to empty array while loading.
 */
export function useTemplateEntries(templateId: string | null | undefined) {
  const { data: templates } = useListTemplates();
  if (!templateId || !templates) return [];
  return templates.find((t) => t.id === templateId)?.entries ?? [];
}

/**
 * Invalidate the templates query (call after mutations).
 */
export function useInvalidateTemplates() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: getListTemplatesQueryKey() });
}

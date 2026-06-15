import { useCallback, useEffect, useState } from "react";
import { Platform } from "react-native";
import { useDb } from "@/context/DbContext";
import {
  getTemplateCategoriesFromDb,
  getTemplateEntriesFromDb,
  getCustomCategories,
  getAllCustomCategories,
  createCustomCategory,
  updateCustomCategory,
  deleteCustomCategory,
  getRecentCategories,
  clearRecentCategories,
  clearAllRecentCategories,
  CustomCategory,
} from "@/lib/categoriesDb";
import { getTemplateCategories } from "@/lib/templateData";

/**
 * Returns the ordered category list for a given template + entry type.
 * Reads from the `template_categories` table (synced from server).
 * Falls back to the hardcoded `templateData.ts` list when the DB table
 * is empty (e.g. first launch before first sync).
 */
export function useTemplateCategories(
  templateId: string | null | undefined,
  entryType: string
): string[] {
  const { ready } = useDb();
  const [categories, setCategories] = useState<string[]>(() =>
    getTemplateCategories(templateId, entryType)
  );

  const load = useCallback(() => {
    if (!ready || Platform.OS === "web" || !templateId) {
      setCategories(getTemplateCategories(templateId, entryType));
      return;
    }
    const fromDb = getTemplateCategoriesFromDb(templateId, entryType);
    if (fromDb.length > 0) {
      setCategories(fromDb);
      return;
    }
    // Secondary source: derive distinct categories from the cached full
    // template entries (also populated by sync). Keeps the dropdown working
    // even if the deduped category table is empty for this entry type.
    const seen = new Set<string>();
    const derived: string[] = [];
    for (const e of getTemplateEntriesFromDb(templateId)) {
      if (e.entry_type !== entryType) continue;
      const cat = (e.category ?? "").trim();
      if (cat && !seen.has(cat)) {
        seen.add(cat);
        derived.push(cat);
      }
    }
    if (derived.length > 0) {
      setCategories(derived);
      return;
    }
    // Final fallback: hardcoded definitions (covers first-launch before sync)
    setCategories(getTemplateCategories(templateId, entryType));
  }, [ready, templateId, entryType]);

  useEffect(() => {
    load();
  }, [load]);

  return categories;
}

/**
 * All custom categories for a specific entry type, managed in local SQLite.
 */
export function useCustomCategories(entryType: string) {
  const { ready } = useDb();
  const [categories, setCategories] = useState<CustomCategory[]>([]);

  const load = useCallback(() => {
    if (!ready || Platform.OS === "web") return;
    setCategories(getCustomCategories(entryType));
  }, [ready, entryType]);

  useEffect(() => {
    load();
  }, [load]);

  return {
    categories,
    add: (text: string) => {
      createCustomCategory(text, entryType);
      load();
    },
    update: (id: string, text: string, newEntryType: string) => {
      updateCustomCategory(id, text, newEntryType);
      load();
    },
    remove: (id: string) => {
      deleteCustomCategory(id);
      load();
    },
    refresh: load,
  };
}

/**
 * Returns the most recently selected categories for a template + entry type.
 * Refreshed each time the sheet opens (caller controls when to reload via `refresh`).
 */
export function useRecentCategories(
  templateId: string | null | undefined,
  entryType: string
) {
  const { ready } = useDb();
  const [recents, setRecents] = useState<string[]>([]);

  const load = useCallback(() => {
    if (!ready || Platform.OS === "web" || !templateId) {
      setRecents([]);
      return;
    }
    setRecents(getRecentCategories(templateId, entryType));
  }, [ready, templateId, entryType]);

  useEffect(() => {
    load();
  }, [load]);

  const clear = useCallback(() => {
    if (!templateId) return;
    clearRecentCategories(templateId, entryType);
    setRecents([]);
  }, [templateId, entryType]);

  return { recents, refresh: load, clear };
}

/**
 * All custom categories regardless of entry type (for the Settings screen).
 */
export function useAllCustomCategories() {
  const { ready } = useDb();
  const [categories, setCategories] = useState<CustomCategory[]>([]);

  const load = useCallback(() => {
    if (!ready || Platform.OS === "web") return;
    setCategories(getAllCustomCategories());
  }, [ready]);

  useEffect(() => {
    load();
  }, [load]);

  return {
    categories,
    add: (text: string, entryType: string) => {
      createCustomCategory(text, entryType);
      load();
    },
    update: (id: string, text: string, entryType: string) => {
      updateCustomCategory(id, text, entryType);
      load();
    },
    remove: (id: string) => {
      deleteCustomCategory(id);
      load();
    },
    refresh: load,
  };
}

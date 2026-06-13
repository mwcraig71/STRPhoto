import { useCallback, useEffect, useState } from "react";
import { Platform } from "react-native";
import { useDb } from "@/context/DbContext";
import {
  DescriptionShortcut,
  LocationShortcut,
  createDescriptionShortcut,
  createLocationShortcut,
  deleteDescriptionShortcut,
  deleteLocationShortcut,
  getDescriptionShortcuts,
  getLocationShortcuts,
  updateDescriptionShortcut,
  updateLocationShortcut,
} from "@/lib/shortcutsDb";

export function useDescriptionShortcuts() {
  const { ready } = useDb();
  const [shortcuts, setShortcuts] = useState<DescriptionShortcut[]>([]);

  const load = useCallback(() => {
    if (!ready || Platform.OS === "web") return;
    setShortcuts(getDescriptionShortcuts());
  }, [ready]);

  useEffect(() => {
    load();
  }, [load]);

  return {
    shortcuts,
    add: (text: string, category?: string | null) => {
      createDescriptionShortcut(text, category);
      load();
    },
    update: (id: string, text: string, category?: string | null) => {
      updateDescriptionShortcut(id, text, category);
      load();
    },
    remove: (id: string) => {
      deleteDescriptionShortcut(id);
      load();
    },
    refresh: load,
  };
}

export function useLocationShortcuts() {
  const { ready } = useDb();
  const [shortcuts, setShortcuts] = useState<LocationShortcut[]>([]);

  const load = useCallback(() => {
    if (!ready || Platform.OS === "web") return;
    setShortcuts(getLocationShortcuts());
  }, [ready]);

  useEffect(() => {
    load();
  }, [load]);

  return {
    shortcuts,
    add: (text: string, category?: string | null) => {
      createLocationShortcut(text, category);
      load();
    },
    update: (id: string, text: string, category?: string | null) => {
      updateLocationShortcut(id, text, category);
      load();
    },
    remove: (id: string) => {
      deleteLocationShortcut(id);
      load();
    },
    refresh: load,
  };
}

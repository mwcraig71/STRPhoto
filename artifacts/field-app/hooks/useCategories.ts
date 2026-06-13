import { useCallback, useEffect, useState } from "react";
import { Platform } from "react-native";
import { useDb } from "@/context/DbContext";
import {
  Category,
  createCategory,
  deleteCategory,
  getCategories,
  updateCategory,
} from "@/lib/categoriesDb";

export function useCategories() {
  const { ready } = useDb();
  const [categories, setCategories] = useState<Category[]>([]);

  const load = useCallback(() => {
    if (!ready || Platform.OS === "web") return;
    setCategories(getCategories());
  }, [ready]);

  useEffect(() => {
    load();
  }, [load]);

  return {
    categories,
    add: (name: string) => { createCategory(name); load(); },
    update: (id: string, name: string) => { updateCategory(id, name); load(); },
    remove: (id: string) => { deleteCategory(id); load(); },
    refresh: load,
  };
}

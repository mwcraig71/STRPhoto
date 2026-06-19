import { NC_TEMPLATE, TX_TEMPLATE, TX_NSTM_TEMPLATE, SC_SCDOT_TEMPLATE } from "./nc-template";
import type { NcTemplateEntry } from "./nc-template";
import type { Template } from "@workspace/api-client-react";

export type { NcTemplateEntry };
export type { ColumnVisibility };

// ── Types ──────────────────────────────────────────────────────────────────────
export interface ColumnVisibility {
  invLooking?: boolean;          // true = hidden on inventory tab
  invLocation?: boolean;         // true = hidden on inventory tab
  invRepairCategory?: boolean;   // true = hidden on inventory tab
  invCommentStatus?: boolean;    // true = hidden on inventory tab
  invReportFlag?: boolean;       // true = hidden on inventory tab
  defLooking?: boolean;          // true = hidden on defect tab
  defLocation?: boolean;         // true = hidden on defect tab
  defFua?: boolean;              // true = hidden on defect tab
  defRepairCategory?: boolean;   // true = hidden on defect tab
  defCommentStatus?: boolean;    // true = hidden on defect tab
  defReportFlag?: boolean;       // true = hidden on defect tab
  photoEnd?: boolean;            // true = hidden on both tabs (hides Photo # End column)
}

export interface TemplateConfig {
  id: string;
  name: string;
  fuaLabel?: string;
  hiddenColumns?: ColumnVisibility;
  maxPhotoSizeKb?: number | null;
  requiredAspectRatio?: string | null;
  dateStampRequired?: boolean;
}

// ── Storage keys ───────────────────────────────────────────────────────────────
const LIST_KEY = "photo-log-templates-v2:list";
const DISMISSED_KEY = "photo-log-templates-v2:dismissed";
const entriesKey = (id: string) =>
  `photo-log-templates-v2:entries:${encodeURIComponent(id)}`;

// ── Built-in defaults (used as offline fallback before first server fetch) ─────
const BUILTIN_DEFAULTS: Record<string, NcTemplateEntry[]> = {
  NC: NC_TEMPLATE,
  TX: TX_TEMPLATE,
  "TX - NSTM": TX_NSTM_TEMPLATE,
  SC: SC_SCDOT_TEMPLATE,
};

const INITIAL_LIST: TemplateConfig[] = [
  { id: "NC", name: "NC — NCDOT Standard" },
  { id: "TX", name: "TX — Routine" },
  { id: "TX - NSTM", name: "TX-NSTM — Fracture Critical" },
  { id: "SC", name: "SC — SCDOT" },
];

// ── Server sync ────────────────────────────────────────────────────────────────
/**
 * Called by useTemplates when server data arrives.
 * Writes the full template list and all entries to localStorage so that
 * synchronous helpers (getTemplateEntries, getTemplateList) work offline
 * and during the offline sync queue replay.
 */
export function syncTemplatesCache(templates: Template[]): void {
  const list: TemplateConfig[] = templates.map((t) => ({
    id: t.id,
    name: t.name,
    fuaLabel: t.fuaLabel ?? undefined,
    hiddenColumns: t.hiddenColumns as ColumnVisibility | undefined,
    maxPhotoSizeKb: t.maxPhotoSizeKb ?? null,
    requiredAspectRatio: t.requiredAspectRatio ?? null,
    dateStampRequired: t.dateStampRequired ?? false,
  }));
  _saveTemplateList(list);

  for (const t of templates) {
    const entries: NcTemplateEntry[] = (t.entries ?? []).map((e) => ({
      category: e.category ?? "",
      description: e.description ?? "",
      looking: e.looking ?? undefined,
      location: e.location ?? undefined,
      sortOrder: e.dso ?? undefined,
      entryType: (e.entryType as "inventory" | "defect") ?? "inventory",
      fua: e.fua ?? undefined,
      isRequired: e.isRequired ?? undefined,
      repairCategory: e.repairCategory ?? undefined,
      commentStatus: e.commentStatus ?? undefined,
      reportFlag: e.reportFlag ?? undefined,
    }));
    localStorage.setItem(entriesKey(t.id), JSON.stringify(entries));
  }
}

// ── Dismissed builtins ────────────────────────────────────────────────────────
function _getDismissed(): Set<string> {
  try {
    const raw = localStorage.getItem(DISMISSED_KEY);
    if (raw) return new Set(JSON.parse(raw) as string[]);
  } catch {}
  return new Set();
}

function _addDismissed(id: string): void {
  const set = _getDismissed();
  set.add(id);
  localStorage.setItem(DISMISSED_KEY, JSON.stringify([...set]));
}

// ── Core list operations ───────────────────────────────────────────────────────
export function getTemplateList(): TemplateConfig[] {
  try {
    const raw = localStorage.getItem(LIST_KEY);
    if (raw) return JSON.parse(raw) as TemplateConfig[];
  } catch {}
  // Offline fallback: return built-in defaults before server data arrives
  _saveTemplateList(INITIAL_LIST);
  return [...INITIAL_LIST];
}

export function saveTemplateList(list: TemplateConfig[]): void {
  _saveTemplateList(list);
}

function _saveTemplateList(list: TemplateConfig[]): void {
  localStorage.setItem(LIST_KEY, JSON.stringify(list));
}

// ── Per-template entry operations ─────────────────────────────────────────────
export function getTemplateEntries(id: string): NcTemplateEntry[] {
  try {
    const raw = localStorage.getItem(entriesKey(id));
    if (raw) return JSON.parse(raw) as NcTemplateEntry[];
  } catch {}
  // Offline fallback before first server sync
  return [...(BUILTIN_DEFAULTS[id] ?? [])];
}

export function saveTemplateEntries(id: string, entries: NcTemplateEntry[]): void {
  localStorage.setItem(entriesKey(id), JSON.stringify(entries));
}

// ── Template CRUD (local shims — server is the source of truth) ───────────────
export function createTemplate(name: string, sourceId?: string): TemplateConfig {
  const id = `tpl-${Date.now()}`;
  const entries = sourceId ? [...getTemplateEntries(sourceId)] : [];
  saveTemplateEntries(id, entries);
  const list = getTemplateList();
  const cfg: TemplateConfig = { id, name };
  _saveTemplateList([...list, cfg]);
  return cfg;
}

export function renameTemplate(id: string, name: string): void {
  const list = getTemplateList();
  _saveTemplateList(list.map((t) => (t.id === id ? { ...t, name } : t)));
}

export function deleteTemplate(id: string): void {
  if (BUILTIN_DEFAULTS[id] || INITIAL_LIST.some((t) => t.id === id)) {
    _addDismissed(id);
  }
  try {
    const raw = localStorage.getItem(LIST_KEY);
    const list: TemplateConfig[] = raw ? JSON.parse(raw) : [];
    _saveTemplateList(list.filter((t) => t.id !== id));
  } catch {}
  try { localStorage.removeItem(entriesKey(id)); } catch {}
}

// ── Backward-compat shim ──────────────────────────────────────────────────────
export const TEMPLATE_STATES = ["NC", "TX", "TX - NSTM"] as const;
export type TemplateState = (typeof TEMPLATE_STATES)[number];

export function getTemplate(state: TemplateState): NcTemplateEntry[] {
  return getTemplateEntries(state);
}

export function saveTemplate(state: TemplateState, rows: NcTemplateEntry[]): void {
  saveTemplateEntries(state, rows);
}

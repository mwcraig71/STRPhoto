import { NC_TEMPLATE, TX_TEMPLATE, TX_NSTM_TEMPLATE, SC_SCDOT_TEMPLATE } from "./nc-template";
import type { NcTemplateEntry } from "./nc-template";

export type { NcTemplateEntry };
export type { ColumnVisibility };

// ── Types ──────────────────────────────────────────────────────────────────────
export interface ColumnVisibility {
  invLooking?: boolean;   // true = hidden on inventory tab
  invLocation?: boolean;  // true = hidden on inventory tab
  defLooking?: boolean;   // true = hidden on defect tab
  defLocation?: boolean;  // true = hidden on defect tab
  defFua?: boolean;       // true = hidden on defect tab
}

export interface TemplateConfig {
  id: string;
  name: string;
  fuaLabel?: string;
  hiddenColumns?: ColumnVisibility;
}

// ── Storage keys ───────────────────────────────────────────────────────────────
const LIST_KEY = "photo-log-templates-v2:list";
const DISMISSED_KEY = "photo-log-templates-v2:dismissed";
const entriesKey = (id: string) =>
  `photo-log-templates-v2:entries:${encodeURIComponent(id)}`;

// ── Built-in defaults ─────────────────────────────────────────────────────────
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

// ── Dismissed builtins ────────────────────────────────────────────────────────
// Builtins the user has explicitly deleted — _withUpgrades will not re-add them.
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

// ── Categories that belong to SC defect rows — used to migrate old templates ──
const _SC_DEFECT_CATEGORIES = new Set(
  (BUILTIN_DEFAULTS["SC"] ?? []).map((e) => e.category).filter(Boolean)
);

// ── Upgrade / migration pass ──────────────────────────────────────────────────
// Appends any missing builtins (that haven't been dismissed) and migrates
// legacy SC-like user templates to entryType: "defect".
function _withUpgrades(list: TemplateConfig[]): TemplateConfig[] {
  // Migrate entries for non-builtin templates that match the SC defect category set
  for (const tpl of list) {
    if (BUILTIN_DEFAULTS[tpl.id]) continue; // skip builtins
    try {
      const raw = localStorage.getItem(entriesKey(tpl.id));
      if (!raw) continue;
      const entries: NcTemplateEntry[] = JSON.parse(raw);
      const allLackType = entries.length > 0 && entries.every((e) => !e.entryType);
      const allMatchSC = entries.every((e) => e.category && _SC_DEFECT_CATEGORIES.has(e.category));
      if (allLackType && allMatchSC) {
        saveTemplateEntries(tpl.id, entries.map((e) => ({ ...e, entryType: "defect" as const })));
      }
    } catch {}
  }

  const dismissed = _getDismissed();
  const existingIds = new Set(list.map((t) => t.id));
  const additions = INITIAL_LIST.filter((t) => !existingIds.has(t.id) && !dismissed.has(t.id));
  if (additions.length === 0) return list;
  const upgraded = [...list, ...additions];
  _saveTemplateList(upgraded);
  return upgraded;
}

// ── Core list operations ───────────────────────────────────────────────────────
export function getTemplateList(): TemplateConfig[] {
  try {
    const raw = localStorage.getItem(LIST_KEY);
    if (raw) return _withUpgrades(JSON.parse(raw) as TemplateConfig[]);
  } catch {}
  // First run: initialize with built-ins and migrate any v1 data
  _saveTemplateList(INITIAL_LIST);
  for (const cfg of INITIAL_LIST) {
    try {
      const v1 = localStorage.getItem(`photo-log-template-v1:${cfg.id}`);
      if (v1) localStorage.setItem(entriesKey(cfg.id), v1);
    } catch {}
  }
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
  return [...(BUILTIN_DEFAULTS[id] ?? [])];
}

export function saveTemplateEntries(id: string, entries: NcTemplateEntry[]): void {
  localStorage.setItem(entriesKey(id), JSON.stringify(entries));
}

// ── Template CRUD ─────────────────────────────────────────────────────────────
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
  // If this is a known builtin, mark it dismissed so _withUpgrades never re-adds it
  if (BUILTIN_DEFAULTS[id] || INITIAL_LIST.some((t) => t.id === id)) {
    _addDismissed(id);
  }
  // Read list directly from storage (bypassing _withUpgrades) to avoid re-adding
  // the template we just marked as dismissed before the filter runs.
  try {
    const raw = localStorage.getItem(LIST_KEY);
    const list: TemplateConfig[] = raw ? JSON.parse(raw) : [];
    _saveTemplateList(list.filter((t) => t.id !== id));
  } catch {}
  try { localStorage.removeItem(entriesKey(id)); } catch {}
}

// ── Backward-compat shim (used by dashboard.tsx) ──────────────────────────────
export const TEMPLATE_STATES = ["NC", "TX", "TX - NSTM"] as const;
export type TemplateState = (typeof TEMPLATE_STATES)[number];

export function getTemplate(state: TemplateState): NcTemplateEntry[] {
  getTemplateList(); // ensure v2 is initialized / migration runs
  return getTemplateEntries(state);
}

export function saveTemplate(state: TemplateState, rows: NcTemplateEntry[]): void {
  saveTemplateEntries(state, rows);
}

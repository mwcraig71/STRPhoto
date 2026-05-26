import { NC_TEMPLATE, TX_TEMPLATE, TX_NSTM_TEMPLATE, SC_SCDOT_TEMPLATE } from "./nc-template";
import type { NcTemplateEntry } from "./nc-template";

export type { NcTemplateEntry };

// ── Types ──────────────────────────────────────────────────────────────────────
export interface TemplateConfig {
  id: string;
  name: string;
  fuaLabel?: string;
}

// ── Storage keys ───────────────────────────────────────────────────────────────
const LIST_KEY = "photo-log-templates-v2:list";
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

// Ensure any missing builtins are appended to an existing user list
function _withUpgrades(list: TemplateConfig[]): TemplateConfig[] {
  const existingIds = new Set(list.map((t) => t.id));
  const additions = INITIAL_LIST.filter((t) => !existingIds.has(t.id));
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
  const list = getTemplateList();
  _saveTemplateList(list.filter((t) => t.id !== id));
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

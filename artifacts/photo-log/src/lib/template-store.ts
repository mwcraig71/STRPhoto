import { NC_TEMPLATE, TX_TEMPLATE, TX_NSTM_TEMPLATE } from "./nc-template";
import type { NcTemplateEntry } from "./nc-template";

export type { NcTemplateEntry };

export const TEMPLATE_STATES = ["NC", "TX", "TX - NSTM"] as const;
export type TemplateState = (typeof TEMPLATE_STATES)[number];

const DEFAULTS: Record<TemplateState, NcTemplateEntry[]> = {
  NC: NC_TEMPLATE,
  TX: TX_TEMPLATE,
  "TX - NSTM": TX_NSTM_TEMPLATE,
};

const storageKey = (state: TemplateState) => `photo-log-template-v1:${state}`;

export function getTemplate(state: TemplateState): NcTemplateEntry[] {
  try {
    const raw = localStorage.getItem(storageKey(state));
    if (raw) return JSON.parse(raw) as NcTemplateEntry[];
  } catch {}
  return [...DEFAULTS[state]];
}

export function saveTemplate(state: TemplateState, rows: NcTemplateEntry[]): void {
  localStorage.setItem(storageKey(state), JSON.stringify(rows));
}

export function resetTemplate(state: TemplateState): NcTemplateEntry[] {
  localStorage.removeItem(storageKey(state));
  return [...DEFAULTS[state]];
}

export function isCustomized(state: TemplateState): boolean {
  return localStorage.getItem(storageKey(state)) !== null;
}

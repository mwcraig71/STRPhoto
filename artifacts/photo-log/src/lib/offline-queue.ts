import { get, update } from "idb-keyval";
import type { PhotoLogInput, PhotoEntryInput } from "@workspace/api-client-react";
import type { NcTemplateEntry } from "./template-store";

const QUEUE_KEY = "offline-ops-v1";

/** Ops that keep getting rejected by the server stop retrying after this many
 *  attempts so a poison op can't hammer the API every 30 s forever. */
export const MAX_OP_ATTEMPTS = 10;

export interface PendingCreateLog {
  opId: string;
  type: "createLog";
  tempId: number;
  logData: PhotoLogInput;
  /** @deprecated stored for backward-compat; prefer templateEntries */
  templateId: string;
  /** Full snapshot of template entries at enqueue time. More reliable than
   * templateId alone because templates can change or be deleted before sync. */
  templateEntries?: NcTemplateEntry[];
  createdAt: number;
  attempts?: number;
  lastError?: string;
}

export interface PendingCreateEntry {
  opId: string;
  type: "createEntry";
  tempEntryId: number;
  logId: number;
  entryData: PhotoEntryInput;
  createdAt: number;
  attempts?: number;
  lastError?: string;
}

export type PendingOp = PendingCreateLog | PendingCreateEntry;

function notifyChanged(): void {
  window.dispatchEvent(new CustomEvent("offline-queue-changed"));
}

/**
 * All queue mutations go through idb-keyval's `update`, which performs an
 * atomic read-modify-write inside a single IndexedDB transaction. The old
 * separate load() → save() pattern had a lost-update race: an enqueue landing
 * while the sync loop was dequeuing could be silently overwritten.
 */
async function mutate(fn: (ops: PendingOp[]) => PendingOp[]): Promise<void> {
  await update<PendingOp[]>(QUEUE_KEY, (ops) => fn(ops ?? []));
  notifyChanged();
}

export async function enqueue(op: PendingOp): Promise<void> {
  await mutate((ops) => [...ops, op]);
}

export async function dequeue(opId: string): Promise<void> {
  await mutate((ops) => ops.filter((o) => o.opId !== opId));
}

/** Record a failed attempt against an op (server rejected it). */
export async function markAttempt(opId: string, error: string): Promise<void> {
  await mutate((ops) =>
    ops.map((o) =>
      o.opId === opId
        ? { ...o, attempts: (o.attempts ?? 0) + 1, lastError: error }
        : o,
    ),
  );
}

export async function getPendingOps(): Promise<PendingOp[]> {
  return (await get<PendingOp[]>(QUEUE_KEY)) ?? [];
}

/** Ops still eligible for sync (under the retry cap). */
export async function getSyncableOps(): Promise<PendingOp[]> {
  return (await getPendingOps()).filter(
    (o) => (o.attempts ?? 0) < MAX_OP_ATTEMPTS,
  );
}

export function makeTempId(): number {
  return -(Date.now() + Math.floor(Math.random() * 1000));
}

export function isTempId(id: number): boolean {
  return id < 0;
}

export function makeOpId(): string {
  return `op-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

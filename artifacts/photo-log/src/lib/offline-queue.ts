import { get, set } from "idb-keyval";
import type { PhotoLogInput, PhotoEntryInput } from "@workspace/api-client-react";
import type { NcTemplateEntry } from "./template-store";

const QUEUE_KEY = "offline-ops-v1";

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
}

export interface PendingCreateEntry {
  opId: string;
  type: "createEntry";
  tempEntryId: number;
  logId: number;
  entryData: PhotoEntryInput;
  createdAt: number;
}

export type PendingOp = PendingCreateLog | PendingCreateEntry;

async function load(): Promise<PendingOp[]> {
  return (await get<PendingOp[]>(QUEUE_KEY)) ?? [];
}

async function save(ops: PendingOp[]): Promise<void> {
  await set(QUEUE_KEY, ops);
  window.dispatchEvent(new CustomEvent("offline-queue-changed"));
}

export async function enqueue(op: PendingOp): Promise<void> {
  const ops = await load();
  await save([...ops, op]);
}

export async function dequeue(opId: string): Promise<void> {
  const ops = await load();
  await save(ops.filter((o) => o.opId !== opId));
}

export async function getPendingOps(): Promise<PendingOp[]> {
  return load();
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

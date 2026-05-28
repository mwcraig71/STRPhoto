/** Generate a local ID that won't collide with server integer IDs */
export function localId(): string {
  return "local-" + Date.now().toString() + "-" + Math.random().toString(36).slice(2, 8);
}

export function isLocalId(id: string): boolean {
  return id.startsWith("local-");
}

export function now(): string {
  return new Date().toISOString();
}

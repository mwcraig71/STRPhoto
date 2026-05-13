/**
 * Converts Date objects to ISO strings so Zod schemas expecting `string`
 * for createdAt/updatedAt can parse Drizzle results without throwing.
 */
export function serializeDates<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

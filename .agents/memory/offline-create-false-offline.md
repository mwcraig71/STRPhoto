---
name: Offline-first create & false-offline in iframe
description: Why log/record create must not pre-gate on navigator.onLine, and how to fall back to the offline queue correctly under React Query offlineFirst.
---

# Online-first create with safe offline fallback

When a mutation can fall back to a local offline queue, do NOT pre-gate the
network attempt on `navigator.onLine`.

**Why:** Inside the Replit preview (a proxied iframe) `navigator.onLine` can be
falsely `false`. A `if (!navigator.onLine) { enqueueOffline(); return; }` guard
then routes every real create into the offline queue, so it never POSTs and the
record "doesn't show up" even though the DB/API are healthy.

**How to apply:**
- Always attempt the server create first. Override the mutation with
  `networkMode: "always"` (e.g. `useCreateX({ mutation: { networkMode: "always" } })`)
  so it never pauses in offlineFirst mode — it always fires and resolves/rejects.
  (Global QueryClient here uses `networkMode: "offlineFirst"`, which would leave
  `mutateAsync` pending/paused when truly offline.)
- In the catch, distinguish failure kind before deciding to queue:
  - HTTP 4xx/5xx → the generated client throws `ApiError` (has `.name === "ApiError"`
    and `.status`). This means we ARE online but the request was rejected — surface
    a user-visible error (toast), do NOT silently enqueue a temp log.
  - Network/transport failure (truly offline) → native `TypeError` (fetch rejects).
    Only this case should enqueue offline.
  - `ApiError` is defined in `lib/api-client-react/src/custom-fetch.ts` but is NOT
    re-exported from the package index, so detect it structurally via
    `err.name === "ApiError"` rather than importing the class.

# Stale persisted React Query cache hiding new data

`PersistQueryClientProvider` + `staleTime` + `refetchOnWindowFocus:false` can serve
stale lists/dropdowns (e.g. a newly added template missing from a create dialog).

**How to apply:** refetch on the relevant user action (e.g. call `refetch()` when
opening the create dialog) and give dropdowns a real local fallback
(`getTemplateList()`) instead of `[]` so freshly added options appear even before
the network round-trip resolves.

---
name: template-store hydration
description: getTemplateList() returns an offline fallback before server sync — gate any preset-seeding on useTemplates() data.
---

# Seeding UI state from template presets

`getTemplateList()` / `getTemplateEntries()` (photo-log `template-store.ts`) return a built-in
`INITIAL_LIST` / `BUILTIN_DEFAULTS` fallback when localStorage has no synced data yet. That fallback
has only `id`/`name` — it lacks DB requirement fields (`requiredAspectRatio`, `maxPhotoSizeKb`,
`dateStampRequired`).

**Rule:** When seeding component state from a template preset *once* (e.g. a `presetAppliedRef` guard),
gate the effect on `useTemplates()` `data` being present. Reading `getTemplateList()` before the
server query hydrates can apply the empty fallback, flip the "applied" flag, and never re-seed when
the real DB fields arrive.

**Why:** `syncTemplatesCache` only writes localStorage after the React Query (`useListTemplates`)
resolves; synchronous helpers return defaults until then.

**How to apply:** add `serverTemplates` (from `useTemplates()`) to the seeding effect's deps and bail
while it's undefined.

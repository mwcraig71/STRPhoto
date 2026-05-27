# Bridge Photo Log

A field-first web app for bridge inspection teams to organize, label, and export photo documentation across multiple state DOT standards (NCDOT, TxDOT, SCDOT).

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/photo-log/` — React+Vite frontend
  - `src/pages/dashboard.tsx` — log list & create dialog
  - `src/pages/photos-working.tsx` — photo upload, assignment, sort, bulk tools
  - `src/pages/photo-log-editor.tsx` — per-log data entry grid
  - `src/pages/settings.tsx` — template CRUD editor
  - `src/lib/template-store.ts` — localStorage template read/write; built-in defaults
  - `src/lib/nc-template.ts` — hardcoded NC, TX, TX-NSTM template entries
- `artifacts/api-server/` — Express 5 API
  - `src/routes/photoEntries.ts` — CRUD for photo entries (includes dso field)
  - `src/routes/photoLogs.ts` — CRUD for photo logs
- `lib/db/src/schema/photoEntries.ts` — Drizzle schema; source of truth for DB columns
- `lib/api-spec/` — OpenAPI spec; run codegen after changes

## Architecture decisions

- **Templates live in the database, shared across all devices.** Two tables: `photo_log_templates` and `template_entries`. The API seeds the four built-in templates (NC, TX, TX-NSTM, SC) on first GET if the table is empty. Settings page reads/writes via API; the `useTemplates` hook keeps a localStorage cache in sync so offline/sync code can access templates synchronously.
- **Offline log creation embeds the full template snapshot.** `PendingCreateLog` stores `templateEntries` (the actual rows at enqueue time) rather than just `templateId`. This makes sync resilient to template changes between log creation and sync, and avoids any server lookup during replay.
- **DSO is immutable after seeding.** The `dso` column stores the template's standard sort order at creation time; `sortOrder` tracks the current display position and can change freely. DSO is always read-only in the UI.
- **API server must be restarted after Drizzle schema changes.** The dev server bundles at startup; new columns are invisible until restart.
- **Template ID ≠ state code.** User-created templates get generated IDs (`tpl-{timestamp}`). The create dialog reads `getTemplateList()` dynamically and uses template ID (not state abbreviation) to seed entries.
- **OpenAPI-first contract.** Add endpoints to the spec first, run codegen, then implement. Never hand-write React Query hooks.

## Product

See `PRD.md` for full product requirements.

Key pages:
- `/` — Dashboard: list, create, delete logs
- `/logs/:id` — Photo Log Editor: per-entry data grid with DSO, category, photo assignment
- `/photos` — Photos landing: logs grouped by structure
- `/photos/:structureId` — Photos Working: bulk upload, auto-assign, sort by DSO, bulk crop/stamp
- `/logs/:id/rename` — File rename utility using File System Access API
- `/settings` — Template management

## User preferences

- Changelog (`CHANGELOG.md`) is append-only — never delete entries from it.
- PRD (`PRD.md`) should be kept up to date as features change.

## Gotchas

- After any Drizzle schema change, restart the API Server workflow or new columns won't be picked up.
- `looking` field in Drizzle maps to SQL column `looking_direction` — keep in sync.
- Pre-existing TS error `tsconfig.json(21,5) TS6306` about `lib/object-storage-web` missing `composite: true` — known issue, safe to ignore.
- Run `pnpm --filter @workspace/api-spec run codegen` after any OpenAPI spec change before editing route handlers or frontend hooks.
- Do NOT run `pnpm dev` at workspace root — use `restart_workflow` instead.

## Pointers

- See `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
- See `CHANGELOG.md` for history of all changes (append-only)
- See `PRD.md` for product requirements and open questions

---
name: Field app manual sync & template size targets
description: Durable decisions for the Expo field app's manual sync, per-template photo size targets, and pnpm/Expo dependency gotcha.
---

# Field app manual sync & photo size

## Sync is fully manual — never automatic
The Expo field app must NOT sync on reconnect, on mount, or on a timer. Nothing leaves the device until the user taps Sync. `SyncContext` may still track connectivity for display and refresh the pending count on a timer, but it must never call the flush itself.

**Why:** Field crews are often on metered/cellular connections at bridge sites; an accidental large upload costs them money and battery. The user explicitly required full manual control.

**How to apply:** Any new code path that could trigger an upload must go through the user-initiated Sync action and the pre-sync confirmation modal — do not add reactive auto-sync effects.

## Per-template photo size target
`maxPhotoSizeKb` is a nullable column on `photo_log_templates` (SQL `max_photo_size_kb`). Blank/null = full quality. Configured in web Settings, served via `/api/templates`, applied at sync time when the user chooses "reduce".

**How to apply:** At sync, map each log's `state` (which holds the template id) to its `maxPhotoSizeKb`. Compression steps JPEG quality/dimensions down toward the target and must never upscale. Fall back to a sane default (1500 KB) when no target is found.

## Template id normalization quirk
Log `state` values and template ids can differ in spacing/casing for the NSTM template — e.g. `TX-NSTM` vs `TX - NSTM`. Normalize (strip spaces, uppercase) before matching state→template, or the size target silently won't apply.

## pnpm isolated node_modules: declare Expo deps explicitly
Any Expo package imported in field-app code (`expo-file-system`, `expo-image-manipulator`, etc.) MUST be declared in `artifacts/field-app/package.json`, even if it already resolves transitively. Under pnpm's isolated `node_modules`, transitive-only packages can fail Metro resolution at runtime.

**Why:** `expo-file-system` was used but undeclared, which is what broke photo uploads. Install with `expo install` (for SDK-compatible versions), then run `pnpm install` to restore any workspace deps the expo install disturbs.

## Expo Go "Failed to download remote update" = cold Metro build outruns proxy timeout
`java.io.IOException: Failed to download remote update` on Expo Go (Android) means the manifest loaded but the JS BUNDLE download timed out — NOT a version/native crash. On Replit the dev bundle is large (~16 MB) and a COLD Metro build takes ~25 s; a fresh device (no cached bundle) waits on that cold build and the proxy connection times out before it finishes. A previously-loaded device works because it has an older bundle cached, which masks the issue.

**Fix:** pre-warm Metro's bundle cache before the user connects — fetch the bundle once server-side so the device gets a cache hit instead of triggering the cold build. Get the bundle URL from the manifest (`curl -H "expo-platform: android" https://$REPLIT_EXPO_DEV_DOMAIN/` → `launchAsset.url`) then `curl` that URL; second fetch should be <1 s. **Do NOT clear Metro's cache (`node_modules/.cache/metro`, `.expo`) casually** — clearing it forces the slow cold build that causes this exact timeout. Metro's cache persists across `restart_workflow`, so once warm it stays fast.

**Why version skew was a red herring here:** an earlier theory blamed cross-package version mismatch and even pinned `expo-file-system` down to `19.0.22` (wrong — reverted). `expo install --fix` to align the whole SDK set (expo `54.0.35`, file-system `19.0.23`, image-manipulator `14.0.8`, font `14.0.12`, router `6.0.24`) is good hygiene and clears the doctor warning, but the actual on-device error was the bundle-download timeout above.

**Debugging notes:** the `/tmp/logs` files from `refresh_all_logs` are SNAPSHOTS from when that tool last ran — they do NOT update on `restart_workflow`; re-run `refresh_all_logs` for current Metro output instead of `tail`-ing the stale file. Expo's Metro can survive `restart_workflow` (traps the signal); to truly restart, `pkill -9 -f "expo start"` then restart. After any `pnpm install`/`expo install`, re-verify workspace deps resolve from their consuming package dirs (root-level resolution showing "missing" is normal under pnpm isolated node_modules).

## Field app caches full template entries; seeds new logs from them
The phone caches each template's FULL entry rows (synced from `/api/templates`) in a local `template_entries` table, separate from the deduped `template_categories` table used by the picker. `pullTemplates()` populates both from one fetch. New-log seeding (`seedEntriesFromTemplate`) reads `template_entries` first and only falls back to the hardcoded `templateData.ts` list when the template was never synced.

**Why:** the hardcoded fallback was missing inventory entries for some templates (e.g. SC had defects only), so the field app's Inventory tab came up empty while the web pre-filled it. DB is source of truth; user-edited/created templates must reach the phone via sync, not code.

**How to apply:** seeding runs ONLY at log creation — existing logs are never retroactively re-seeded. A device must sync at least once to cache a template before a new log will pre-fill. Keep `pullTemplates` populating entries + categories together so the two tables stay consistent.

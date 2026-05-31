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

## Expo Go launch crash = expo package set out of sync (fix with `expo install --fix`)
A native crash instantly on Expo Go launch — Metro bundles fine, no red screen, no JS stack — is usually **cross-package version skew** among expo modules, NOT one bad pin. Adding/declaring one expo module (e.g. `expo-file-system`) can pull it to a newer patch while `expo` itself and `expo-font`/`expo-router` stay behind; mixing native modules from different SDK patch sets crashes at startup. Do NOT hand-pin individual modules to "match Expo Go" — that deepens the skew. Run `expo install --fix` in the artifact dir to align the WHOLE set to one consistent SDK patch, then verify the doctor "packages should be updated" warning is gone.

**Why:** Declaring `expo-file-system` bumped it to `19.0.23` while `expo` stayed `54.0.34` and font/router lagged. Pinning file-system down to `19.0.22` did not help. `expo install --fix` aligned everything (expo `54.0.35`, file-system `19.0.23`, image-manipulator `14.0.8`, font `14.0.12`, router `6.0.24`) and cleared the warning.

**How to apply:** When debugging launch crashes, the `/tmp/logs` files written by `refresh_all_logs` are SNAPSHOTS from when that tool last ran — they do NOT update on `restart_workflow`. Always re-run `refresh_all_logs` to see current Metro output; `tail`-ing the old file shows stale warnings. Expo's Metro can survive `restart_workflow` (traps the signal); if module versions don't take effect, `pkill -9 -f "expo start"`, clear caches (`.expo`, `node_modules/.cache/metro`, `/tmp/metro-*`), then restart. After any `pnpm install`/`expo install`, re-verify workspace deps still resolve from their consuming packages (root-level resolution may show "missing" under pnpm isolated node_modules — that's normal; check from the package dir).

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

# Changelog

All changes to Bridge Photo Log are recorded here in reverse-chronological order. Nothing is ever removed from this file.

---

## 2026-06-29 — Replace multi-photo popup with inline button in edit sheet

### Field App
- Removed the "Add Another Photo?" `Alert.alert()` popup from both the sheet path and the row-camera path.
- **Edit sheet**: after a defect photo is taken and the sheet reopens, an amber "Add Another Photo of This Defect" button appears below the photo preview. Tapping it starts the clone+camera flow; ignoring it (just scrolling past) leaves the entry as-is. The button clears automatically when the sheet is closed.
- **Row-camera path**: after saving a defect photo via the row camera icon, the edit sheet now opens automatically for that entry, where the "Add Another" button is visible — consistent with the sheet-first UX.

---

## 2026-06-29 — Fix: "Looking" column missing from defect tab in Settings

### Web App (Settings)
- The defect template entry table was missing the "Looking" column entirely — it existed for inventory rows but was never added for defect rows when the `defLooking` hide/show control was added.
- Added `{!hiddenColumns.defLooking && <TableHead>Looking</TableHead>}` to the defect table header (after Location).
- Added `{!hiddenColumns.defLooking && <TableCell><Input looking /></TableCell>}` to the defect row component (after Location).
- Fixed both `colSpan` calculations for the defect tab (empty-state row and group header row) to include `defLooking` so the table stays aligned when the column is visible.

---

## 2026-06-29 — Fix: hiddenColumns / fuaLabel changes never syncing to mobile

### Field App
- **Root cause**: `templatesFingerprint()` only hashed `template_id + entry count + latest entry updatedAt`. Toggling "Looking" (or any other column) in web Settings changes only the template-level `hiddenColumns` JSON — zero entry rows are touched — so the fingerprint stayed identical, `pullTemplates()` returned early on every app open, and the device kept the old visibility settings forever.
- **Fix**: Include `hiddenColumns` and `fuaLabel` in each template's fingerprint token. Any Settings change now produces a different fingerprint on next app launch/sync, which falls through to the full `upsertTemplate` write and picks up the new column visibility.

---

## 2026-06-29 — Fix: multi-photo alert missing from edit-sheet camera path

### Field App
- **Root cause**: "Add Another Photo?" alert was only wired to the row-camera path (`pendingCameraEntryIdRef`). When the user opens the camera from *inside* the edit sheet (the normal path — tap entry → sheet opens → tap camera button), the `EntryEditSheet.useEffect` consumed the camera result silently with no alert.
- **Fix**: Added `onAddAnotherPhoto` prop to `EntryEditSheet`. After consuming a camera result for a defect entry, the sheet now shows the same "Add Another Photo / Done" alert. If the user picks "Add Another", the parent (`log/[id].tsx`) immediately saves the photo to the DB and upload queue, stamps the multi-photo group, creates a clone entry, closes the sheet, and launches the camera for the clone. Subsequent clones continue through the existing row-camera path, which already handles the alert.

---

## 2026-06-29 — Multi-photo defect entries in Field App

### Field App
- **DB schema** — added `multi_photo_group TEXT` and `multi_photo_seq INTEGER` migration columns to `photo_entries` (local SQLite only; each device upgrades on next launch).
- **`lib/logsDb.ts`** — added `multi_photo_group` / `multi_photo_seq` to `LocalEntry`; new `setMultiPhotoGroup(entryId, groupId, seq)` and `createMultiPhotoClone(sourceEntryId, groupId, seq)` functions. `createMultiPhotoClone` copies all metadata fields (category, description, location, looking, DSO, FUA, repair/comment/flag) but no photo, places the clone at end of sort order, and enqueues `create_entry` for sync.
- **`app/log/[id].tsx`** — after saving a defect photo from the row-camera path, an Alert prompts "Add Another Photo" / "Done". Accepting launches the camera again with a cloned entry; each successive clone carries `multi_photo_group` (= original entry ID) and an incrementing `multi_photo_seq`. Entries are always cloned from the original, so all copies share the same metadata. A `multiPhotoMap` useMemo computes "X/Y" labels from the live `entries` list and passes them into each `EntryRow`.
- **`components/EntryRow.tsx`** — new optional `multiPhotoLabel` prop renders a compact `⊞ X/Y` badge (layers icon + fraction) next to the DSO number when an entry is part of a multi-photo group.

---

## 2026-06-29 — Word document export with per-template Word template management

### API Server
- Added `word_template_base64` column to `photo_log_templates` (Drizzle schema + DB push).
- Three new endpoints: `GET /api/templates/:id/word-template` (fetch base64 + filename), `PUT /api/templates/:id/word-template` (upload), `DELETE /api/templates/:id/word-template` (clear).
- Template list and get-with-entries responses now include `hasWordTemplate: boolean`; the raw base64 is never exposed in those responses.

### Photo Log (web)
- **`src/lib/word-export.ts`** — new utility: `buildSampleDocxBase64()` builds a minimal valid .docx from raw OOXML using PizZip; `downloadSampleWordTemplate()` downloads it; `exportPhotoLogWord(templateBase64, data, filename)` fills any .docx via docxtemplater and triggers a browser download.
- **Settings → Word Template section**: per-template "Download sample .docx", "Upload .docx template", and "Clear template" controls; status badge shows whether a custom template is active.
- **Photos Working → Photo Log dropdown**: added "Photo Log Word" item; auto-fetches the custom template if `hasWordTemplate` is set, falls back to the built-in sample; maps all DSO entries (dso, entryType, photoRange, category, description, looking, location, fua, repairCategory, commentStatus, reportFlag, logTitle, logDate) into the docxtemplater data object.

---

## 2026-06-20 — Fix sync bugs found during field testing

### Field App
- **`lib/logsDb.ts` — `createLog`**: Fixed snake_case → camelCase key mismatch in the `create_log` sync payload. `structure_id` and `stations_ahead` were silently dropped by the server schema; now correctly sent as `structureId` and `stationsAhead`.
- **`lib/logsDb.ts` — `setLogComplete`**: Now enqueues an `update_log` op (with `fieldComplete: true/false`) after updating the local flag, so field completion status syncs to the server on the next manual sync.

### API Server / DB / OpenAPI
- Added `field_complete` boolean column (default `false`) to `photo_logs` table in Drizzle schema; pushed migration.
- Added `fieldComplete` to `PhotoLog`, `PhotoLogWithEntries` response schemas and `PhotoLogUpdate` request schema in OpenAPI spec.
- Ran codegen — `fieldComplete` now present in all generated Zod schemas and React Query hooks.

---

## 2026-06-19 — Per-user Microsoft OneDrive sign-in for export

### Photo Log (web)
- **`src/lib/msAuth.ts`** (new): MSAL browser helper wrapping `@azure/msal-browser`. Exports `MS_AUTH_ENABLED` (true when `VITE_MS_CLIENT_ID` is set), `initMsAuth()` (pre-warms MSAL, restores cached account from localStorage), `msSignIn()` (popup), `msSignOut()`, `msGetToken()` (silent + popup fallback). Authority set to `common` so both personal Microsoft accounts and work/school (Azure AD) accounts are accepted.
- **`photos-working.tsx`**: "Send to OneDrive" now opens a sign-in dialog (phase `"signin"`) instead of exporting immediately when `MS_AUTH_ENABLED`. Dialog shows: (a) Microsoft sign-in button (Office blue, inline 4-square logo SVG) if not signed in, (b) account avatar + name/email + "Export files" button if already signed in, (c) "Use a different account" link to sign out and switch. MSAL account cached in `localStorage` so sign-in persists across page refreshes. When `VITE_MS_CLIENT_ID` is not configured, button falls back to the old connector-based flow.

### API Server
- **`src/lib/onedrive.ts`**: refactored to accept `Auth = ReplitConnectors | string`. When auth is a string (user access token), all Graph API calls go directly to `https://graph.microsoft.com/v1.0` with `Authorization: Bearer {token}`. When auth is `ReplitConnectors`, proxies via the Replit connector as before (developer-account fallback).
- **`src/routes/onedrive.ts`**: added optional `msAccessToken` field to the export request schema. When present, passes it as the auth; otherwise falls back to `new ReplitConnectors()`.

---

## 2026-06-18 — OneDrive export from Photos Working page

### API Server
- **`src/lib/onedrive.ts`** (new): `uploadToOneDrive()` uploads a Buffer to `Bridge Monkey/{folderName}/{filename}` using simple PUT for files ≤ 4 MB and chunked upload sessions (3.2 MB chunks, multiple of 320 KiB per Microsoft spec) for larger files. `getOneDriveFolderUrl()` retrieves the OneDrive web URL for the destination folder.
- **`src/routes/onedrive.ts`** (new): `POST /api/onedrive/export` — validates request with Zod, then streams progress as Server-Sent Events (`text/event-stream`). Reads each photo from Replit object storage via `objectStorageService.getObjectEntityFile()`, uploads to OneDrive, then uploads the Excel file from base64. Events: `start`, `progress`, `file-error`, `done`, `fatal`.
- **`src/routes/index.ts`**: registered `onedriveRouter`.

### Photo Log (web)
- **`photos-working.tsx`**: added **"Send to OneDrive"** button in the entry toolbar (next to Export Excel). On click: deduplicates assigned photos by `objectPath`, generates Excel as base64 via `XLSX.write(..., { type: "base64" })`, POSTs to `/api/onedrive/export` and reads the SSE response stream. Progress dialog shows animated progress bar, per-file filename, and file count; success state links directly to the OneDrive folder; error state shows the server message. Button disabled while export is in progress. All state and dialog live inside `FlatEntriesTable` (where `allEntries` and `sizeMap` are in scope).

---

## 2026-06-18 — GPS accuracy indicator on live camera preview strip

### Field App (Expo)
- **`TelemetryOverlay.tsx`** (`components/TelemetryOverlay.tsx`): added `accuracyColor()` helper (green `#22c55e` < 30 ft, yellow `#eab308` < 100 ft, red `#ef4444` otherwise / acquiring) and a colored 8 dp circular dot rendered immediately left of the GPS coordinates in `DataBar`. The dot is controlled by a new `showAccuracyDot` prop (default `true`) on both `DataBar` and the public `TelemetryOverlay`.
- **`camera.tsx`**: the off-screen baked compositor passes `showAccuracyDot={false}` so the indicator dot is live-only and the baked JPEG overlay is unchanged.

---

## 2026-06-18 — Store telemetry metadata (GPS, heading, altitude) on photo entries

### Database
- **5 new nullable columns on `photo_entries`**: `gps_lat` (REAL), `gps_lon` (REAL), `gps_accuracy_ft` (REAL), `altitude_ft` (REAL), `heading_deg` (REAL). Schema updated in `lib/db/src/schema/photoEntries.ts` using Drizzle `real()`. Migration applied via `pnpm --filter @workspace/db run push`.

### API
- **`PhotoEntry`, `PhotoEntryInput`, `PhotoEntryUpdate`** in `lib/api-spec/openapi.yaml` extended with all five telemetry fields (nullable number). Codegen re-run to update React Query hooks and Zod schemas in `lib/api-client-react/` and `lib/api-zod/`.
- **PATCH `/photo-logs/:logId/entries/:id`**: the generated `UpdatePhotoEntryBody` Zod schema now accepts and passes through the telemetry fields to Drizzle; no hand-written route changes needed.

### Field App (Expo)
- **`CameraResult` type** (`lib/cameraResult.ts`): extended with `gpsLat`, `gpsLon`, `gpsAccuracyFt`, `altitudeFt`, `headingDeg` (all `number | null`).
- **`camera.tsx`**: both the TxDOT FUA path (compositeData → setCameraResult) and the normal shutter path now populate the five telemetry fields in `setCameraResult`. FUA path provides all five from the high-accuracy GPS fix; normal path provides `headingDeg` only (null for GPS fields since no position call is made).
- **`lib/db.ts`**: five migration `ALTER TABLE` statements added so existing installs gain the columns on next launch.
- **`lib/logsDb.ts`** (`LocalEntry` interface): added `gps_lat`, `gps_lon`, `gps_accuracy_ft`, `altitude_ft`, `heading_deg` as nullable number fields.
- **`app/log/[id].tsx`** (row-direct camera path): the SQL `UPDATE photo_entries` after a row-camera capture now writes all five telemetry columns. The `upload_photo` sync queue item payload includes the telemetry fields for auditability.
- **`components/EntryEditSheet.tsx`** (sheet camera path): new `telemetry` state captures GPS/heading from `consumeCameraResult()`. On save, telemetry is written to `photo_entries` alongside `local_photo`; the `upload_photo` queue item payload also carries the values.
- **`lib/sync.ts`** (upload_photo flush): after the photo upload completes, the PATCH to the server now includes `gpsLat`, `gpsLon`, `gpsAccuracyFt`, `altitudeFt`, `headingDeg` read from the local DB entry.

### Web Photo Log Editor
- **`photo-log-editor.tsx`** (`SortableRow`): when `gpsLat`, `altitudeFt`, or `headingDeg` are present on an entry, compact read-only chips are displayed below the description in both the desktop table row and the mobile card — showing `lat, lon ±Xft`, `Y ft elev`, and `Z° heading`.

---

## 2026-06-18 — Field app: TxDOT FUA telemetry overlay on photos

### Field App (Expo)
- **`TelemetryOverlay` component** (`components/TelemetryOverlay.tsx`): new component that renders a two-band header — a dark compass strip (scrolled degree scale centred on current true heading, cardinal labels N/NE/E/SE/S/SW/W/NW, white tick marks at every 5°, green centre-line indicator) and a white data bar (heading in `102° E (T)` format, GPS lat/lon as DMS with ±accuracy in feet, altitude in feet).
- **`cameraParams.ts`** (`lib/cameraParams.ts`): new module-level store (mirrors `cameraResult.ts`) that passes `{ isFua, templateId }` from the calling screen to the camera screen without requiring router params.
- **`camera.tsx`**: reads camera params on mount via `isTxDotFua()`; when true, after `takePictureAsync()` it captures a one-shot GPS fix (`Location.getCurrentPositionAsync()`), mounts an off-screen compositor `View` containing the raw photo as an `Image` + `TelemetryOverlay`, then uses `captureRef()` from `react-native-view-shot` to composite them into a single JPEG. The composited URI replaces the raw URI in `setCameraResult()` so the rest of the upload/sync pipeline is unchanged. Non-FUA and non-TxDOT camera paths are unaffected.
- **`EntryEditSheet.tsx`**: `takePhoto()` now calls `setCameraParams({ isFua, templateId })` before navigating to the camera screen, giving the camera the context it needs.
- **`log/[id].tsx`**: `handleOpenCameraForRow()` (direct-from-row camera shortcut) also calls `setCameraParams` with the entry's `fua` field and the log's `state` (template ID).
- Installed `react-native-view-shot` (peer warning for `@tanstack/react-query` version gap is a known pre-existing condition, not introduced here).

---

## 2026-06-18 — Field app: Retake / Choose from Photos on existing photo entries

### Field App (Expo)
- **`EntryRow` preview modal**: replaced the single "Replace photo" button with two side-by-side buttons — **Retake** (opens the custom camera screen with compass + location chips) and **Choose from Photos** (library picker). "Retake" correctly closes the modal first, then routes through `onOpenCamera` so the compass and location chip results propagate back to the entry.
- **`EntryEditSheet` photo section**: same two-button treatment when a photo is already attached — **Retake** (blue, uses `takePhoto` → custom camera) and **Choose from Photos** (muted, library picker). The "Replace" single-button is gone.

---

## 2026-06-18 — Field app: fix camera compass giving wrong directions

### Field App (Expo) — bug fix
- **Replaced raw `Magnetometer` with `Location.watchHeadingAsync()`** in `camera.tsx`. The magnetometer approach had two problems: (1) `Math.atan2(y, x)` used the wrong axis order — swapping x and y treated East as North, rotating every reading 90°; (2) raw magnetometer values drift badly when the phone is held at any tilt (i.e. always, when taking a photo). `watchHeadingAsync()` is tilt-compensated, applies magnetic declination correction, and is the same API `CompassPicker` already uses successfully.

---

## 2026-06-18 — Field app: fix heading + location not auto-saving after camera

### Field App (Expo) — bug fixes
- **`headingLabel` format** (`camera.tsx`): was stored as `"NW (315°)"` which `CompassPicker.valueToDir()` couldn't parse, so no compass button was ever highlighted. Now stored as the full direction name (`"North West"`) matching what `CompassPicker` writes when the user taps a button manually.
- **Row-path location save** (`log/[id].tsx`): when a photo was taken directly from an entry row (not from the edit sheet), the selected location chip was never written to the entry's `location` field. Fixed: both `looking` and `location` are now saved together when they aren't already set, using a dynamically-built SQL SET clause so pre-existing values are never overwritten.

---

## 2026-06-18 — Field app: customizable camera location chips in Settings

### Field App (Expo)
- **Camera screen**: the hardcoded "On Top of Deck / Joint / Abutment / Bent" chip row is now dynamic — chips are read from a new `camera_locations` SQLite table seeded with those four defaults.
- **New `lib/cameraLocationsDb.ts`**: CRUD + move-up/move-down helpers for camera location chips.
- **New `hooks/useCameraLocations.ts`**: React hook (follows the `useShortcuts` pattern) that exposes `locations`, `labels`, `add`, `update`, `remove`, `moveUp`, `moveDown`.
- **`lib/db.ts`**: Added `camera_locations` table (`CREATE TABLE IF NOT EXISTS`) and seed block that inserts the four defaults on first run / fresh install.
- **Settings screen — new "Camera Location Chips" section**:
  - Count badge, Add button, descriptive hint.
  - Each chip row shows ↑ / ↓ reorder arrows, an edit button, and a trash button.
  - Tapping the label or the edit button opens a sheet modal to rename the chip.
  - Adding / editing uses the same page-sheet modal pattern as the rest of Settings.

---

## 2026-06-18 — Field app: entry-row camera button now opens the full custom camera screen

### Field App (Expo)
- **EntryRow camera button**: tapping the camera icon directly from the entry list now navigates to the full `/camera` screen (with compass badge and location chips) instead of launching the bare system `ImagePicker.launchCameraAsync`.
- **`EntryRow`**: added optional `onOpenCamera?: (entry: LocalEntry) => void` prop; when provided, the camera button calls it instead of the system picker.
- **`log/[id].tsx`**: added `handleOpenCameraForRow` callback and `pendingCameraEntryIdRef` to track which entry triggered a row-direct camera open. Updated `useFocusEffect` to branch on two cases:
  - *Row path* — if `pendingCameraEntryIdRef` is set on focus return, consume the camera result and save the photo URI (and compass heading to `looking` if not already set) directly to the entry in SQLite, then enqueue an upload. No edit sheet opens.
  - *Sheet path* — existing behaviour: re-open the edit sheet so it can consume the result.
- Gallery-picker (image icon) remains unchanged.

---

## 2026-06-16 — Field app: column-visibility-aware defect entry fields (Repair Category, Comment Status, Report Flag, FUA)

### Field App (Expo)
- **EntryEditSheet**: Added four new fields controlled by the template's `hiddenColumns` settings:
  - **FUA** toggle — shown when `!defFua`; uses template's `fuaLabel` (e.g. "FUA?" or "Follow-Up Action"). Paired side-by-side with Required Photo when both are visible.
  - **Repair Category** chips — `CX / PX / FX`, shown when `!defRepairCategory`. Tap to select, tap again to clear.
  - **Comment Status** chips — `New / Updated / No change`, shown when `!defCommentStatus`.
  - **Report Flag** toggle — shown when `!defReportFlag`; renders with a red flag icon when active.
  - Repair Category and Comment Status appear in a compact two-column row to minimise vertical space.
  - FUA + Required Photo share one row when FUA is visible; falls back to a full-width Required Photo toggle otherwise.
  - Condensed form layout (gap: 6, reduced label margins, smaller description min-height) so Save Entry stays in the pinned footer.
- **SQLite migrations** (`db.ts`): Added `hidden_columns` / `fua_label` to `templates`; `repair_category` / `comment_status` / `report_flag` to `template_entries` and `photo_entries` — each migration is a no-op if the column already exists.
- **`categoriesDb.ts`**: `AvailableTemplate` and `TemplateEntryRow` updated with new fields; `upsertTemplate` accepts `hiddenColumns` / `fuaLabel`; new helpers `getTemplateHiddenColumns()` and `getTemplateFuaLabel()`.
- **`sync.ts`**: `upsertTemplate` call passes through `hiddenColumns` / `fuaLabel` from server; `entryToInput` includes `repairCategory`, `commentStatus`, `reportFlag` when syncing entries to the server.
- **`logsDb.ts`**: `LocalEntry` interface, `seedEntriesFromTemplate` INSERT, and `updateEntry` SQL + enqueue body all include the three new columns.
- **`app/log/[id].tsx`**: Computes `hiddenColumns` and `fuaLabel` from `log.state` via `useMemo`; passes both to `EntryEditSheet`; `handleSave` forwards all new field values to `updateEntry`.
- **`NewLogSheet.tsx`**: Fallback template list updated to satisfy the extended `AvailableTemplate` type.

### Server / API
- **OpenAPI spec** (`openapi.yaml`): Added `repairCategory`, `commentStatus`, `reportFlag` to `PhotoEntry`, `PhotoEntryInput`, and `PhotoEntryUpdate` schemas.
- **Codegen**: Re-ran Orval to regenerate React Query hooks and Zod schemas.
- **Database**: `pnpm db push` applied three new columns to `photo_entries` in Postgres.

---

## [Unreleased]

### Added — Repair Category, Comment Status, and Report Flag columns in Defect Photos (Settings)
- **DB**: `repair_category`, `comment_status`, `report_flag` columns added to `template_entries` — migration applied
- **API spec + codegen**: `repairCategory`, `commentStatus`, `reportFlag` added to `TemplateEntry` and `TemplateEntryInput`; `defRepairCategory`, `defCommentStatus`, `defReportFlag` added to `ColumnVisibility`; codegen re-run
- **API routes**: all three new fields threaded through seed, copy, and replace entry paths; Zod schema updated; `templateUpdateSchema` includes the new visibility flags
- **Settings page**: Defect Photos table now shows three new columns:
  - **Repair Cat.** — dropdown (—, CX, PX, FX)
  - **Comment Status** — dropdown (—, New, Updated, No change)
  - **Report Flag** — checkbox
  - All three have hide toggles in the "Hide columns" bar on the Defect tab
- **Template store**: `syncTemplatesCache` now includes `repairCategory`, `commentStatus`, and `reportFlag` in localStorage entry serialization

### Added — Repair Category column in Defect Photos (Settings)
- **DB**: new `repair_category` text column on `template_entries` table — migration applied
- **API spec + codegen**: `repairCategory` added to `TemplateEntry` (nullable string) and `TemplateEntryInput`; `defRepairCategory` added to `ColumnVisibility`; codegen re-run
- **API routes**: `repairCategory` threaded through all three entry insert paths (seed, copy-from-source, replace-entries) and the Zod validation schema; `defRepairCategory` added to `templateUpdateSchema`
- **Settings page**: Defect Photos table now shows a "Repair Cat." column with a dropdown (—, CX, PX, FX); value is saved with template entries on Save Changes; "Hide columns" bar on the Defect tab includes a "Repair Cat." toggle that controls column visibility in the photo log editor

### Added — Bridge Monkey logo and branding
- Generated new app logo: monkey hanging from bridge truss while holding a camera up to its face, red/orange silhouette on black background — matches the visual style of the original Bridge Monkey .ai file
- **Field app**: `assets/images/icon.png` replaced with new logo; app display name changed from "Bridge Field" to "Bridge Monkey"; splash screen background updated to `#000000` to match the logo
- **Web app**: favicon updated to PNG logo; nav now shows the logo image alongside "Bridge Monkey" wordmark; page title, OG tags, and Twitter card metadata updated to "Bridge Monkey — Photo Log"

### Added — In-app feedback (bug reports + suggestions)
- **Database**: new `app_feedback` table (type, message, platform, status, createdAt) — migration applied automatically on API start
- **API** (`POST /api/feedback`, `GET /api/feedback`, `PATCH /api/feedback/:id`) — OpenAPI-first; Zod-validated; generated React Query hooks for web
- **Field app** (Settings tab): "Send Feedback" section at the bottom; tapping "Open Feedback Form" opens a slide-up sheet with Bug Report / Suggestion toggle, multi-line message input, and Send button. Submits directly to the API with `platform: "mobile"`.
- **Web app**: "Feedback" nav link added to the header; clicking it goes to `/feedback` — an admin review page that lists all submissions with status filter pills (New / Reviewed / Resolved), a type dropdown (All / Bugs / Suggestions), platform badge, and per-item status dropdown to move items through the workflow. A "Submit Feedback" button in the page header opens the same submit dialog (usable from any page via the nav link).

### Added — Persistent template, title, and team on new inspection log dialog
- **Field app** (`NewLogSheet`): when the "New Inspection Log" sheet opens, template, title, and team are pre-filled from the last successful log creation. Saved to the local SQLite `meta` table — persists across app restarts. Cancelling the sheet does not overwrite the saved values; only a successful create does.
- **Web app** (dashboard): template selection and team are pre-filled from `localStorage` when the "Create New Photo Log" dialog opens. Structure ID and Stations Ahead are intentionally not persisted (bridge-specific per log).

### Added — Swipe-to-delete on entry rows (field app)
- Swipe left on any inventory or defect entry to reveal a red Delete button
- Tapping Delete shows a confirmation: "Are you sure you want to delete this [category]?" with Cancel and Delete options
- Cancel snaps the row back closed; Delete removes the entry immediately with haptic feedback

### Changed — Mark Complete checks all inventory entries for photos (not just required)
- The missing-photo check when marking an inspection complete now covers every inventory entry, not only ones flagged `is_required`
- Warning dialog title updated to "N Inventory Entries Without a Photo" with a bulleted list by category/description
- Header amber badge count now reflects all inventory entries missing a photo
- "All inventory entries have photos" confirmation shown when nothing is missing

### Added — Mark Inspection Complete (field app)
- Checkmark button in the log detail header lets the inspector mark an inspection as field-complete
- Before confirming, the app checks all inventory entries that don't yet have a photo; if any are missing it lists them by category/description and gives the option to "Mark Complete Anyway" or go back and add the photos
- A green "Complete" badge appears in the header when the log is marked complete; tapping the button again offers to reopen
- An amber "N photos needed" badge shows when there are inventory entries without photos but the log isn't complete yet
- `field_complete` column added to local SQLite via migration (no app reinstall required)

### Added — Compass auto-fill on photo capture + persistent category selection (field app)
- **Compass on camera**: when the Camera button is tapped and the Looking field is empty, the app reads the device compass heading immediately before the camera opens (while the user is positioned facing the subject) and fills Looking with the cardinal direction after the shot is confirmed. Falls back silently if location permission is denied or heading unavailable.
- **Persistent category**: the last saved category is remembered per entry type (Inventory / Defect) within a log session. New entries opened via "Add Entry" pre-populate the Category field with that value, so back-to-back defect entries of the same type don't require re-selecting the category each time.

### Changed — Defect entries no longer pre-created on log creation (SCDOT and all templates)
- Only `entryType: "inventory"` entries are seeded when a new log is created; defect entries are excluded
- Defect categories still appear in the "Add Entry" dropdown (sourced from template data, not pre-seeded rows)
- Applies to both the web (online + offline paths) and the field app (synced-from-server + hardcoded-fallback paths)

### Added — SCDOT/NCDOT direction auto-fill from Stations Ahead
- `applyStationsAhead()` resolves `XXXXX`/`XXXX` placeholders in template entry descriptions and `looking` fields at log-creation time, for any template that uses these patterns (currently SCDOT)
- Rules: 1st "XXXXX Approach" → same as SA; 2nd → opposite (N↔S, E↔W); "Backstation (XXXXX…)" → opposite; "Upstation (XXXXX…)" → same as SA; 1st "Feature Intersected (Looking XXXX)" → 90° CW; 2nd → 270° CW
- Applied in web (`dashboard.tsx`) for both online and offline paths; in field app (`logsDb.ts`) for both synced-from-server and hardcoded-fallback paths
- Pattern-based (not sortOrder-based) so it is robust across both web and field-app fallback data that use different sort order numbering

### Added — Stations Ahead direction field on new inspection logs

A "Stations Ahead" picker (North / East / South / West) is now shown in the new-log creation dialog on both the web and field app. The selected direction:

- Is stored on the `photo_logs` record (`stations_ahead` column, Postgres and SQLite).
- Is carried through offline log creation (both the field app queue and the web's optimistic cache include it).
- Automatically pre-fills the **Looking** field on any manually added entry for that log (e.g. "Looking North"). Template-seeded entries keep their own baked-in looking directions.

Changes:
- `lib/db/src/schema/photoLogs.ts` — new `stationsAhead: text("stations_ahead")` column; Drizzle push applied.
- `lib/api-spec/openapi.yaml` — `stationsAhead` added to `PhotoLog`, `PhotoLogInput`, `PhotoLogUpdate`, `PhotoLogWithEntries`; codegen re-run.
- `artifacts/field-app/lib/db.ts` — `ALTER TABLE photo_logs ADD COLUMN stations_ahead TEXT` migration (no-op if column exists).
- `artifacts/field-app/lib/logsDb.ts` — `LocalLog.stations_ahead`; `createLog` and `upsertLogFromServer` updated.
- `artifacts/field-app/components/NewLogSheet.tsx` — direction chip row (N/E/S/W) below the template chips.
- `artifacts/field-app/app/log/[id].tsx` — `handleAdd` pre-fills `looking` from `log.stations_ahead`.
- `artifacts/photo-log/src/pages/dashboard.tsx` — "Stations Ahead" Select added to the create dialog; included in `logData` and offline `fakeLog`.

### Fixed — Templates auto-refresh on startup with change detection

Templates were only refreshed during a manual sync. Now the field app silently pulls templates from the server the first time it comes online after launch (without showing the sync spinner). A fingerprint of each template's entry count and latest `updatedAt` timestamp is stored in a new `meta` SQLite table; if the fingerprint matches the stored value the DB is not rewritten, so there's no unnecessary churn on every app open.

- `artifacts/field-app/lib/db.ts` — new `meta (key, value)` table; `getMetaValue`/`setMetaValue` helpers
- `artifacts/field-app/lib/sync.ts` — `pullTemplates` now computes and compares a fingerprint before writing, saves new fingerprint on change
- `artifacts/field-app/context/SyncContext.tsx` — startup effect silently calls `pullTemplates` the first time `ready + isOnline` are both true

### Fixed — SCDOT template inventory entries missing from hardcoded fallback

Both the field app (`artifacts/field-app/lib/templateData.ts`) and the web (`artifacts/photo-log/src/lib/nc-template.ts`) hardcoded SC fallback data contained only the 7 defect entries. The 18 inventory entries (Posting Signs, Approaches, Profiles, Feature Intersected, Asset ID Plaque, Roadside Hardware, Top of Deck, Joints, Superstructure, Bearings, Substructure ×2) were missing entirely. When a new log was created before the device/browser had synced template data, the Inventory tab came up empty while Defects showed correctly. Both fallbacks now include all 25 SC entries (18 inventory + 7 defect) matching the server data exactly.

### Added — Field app pre-seeds Inventory entries from the real template (parity with web)

In the Expo field app, creating a log only pre-populated the **Defects** tab; the **Inventory** tab came up empty (a lone "Uncategorized" entry), and the inventory category picker showed a free-text box instead of the template's categories. The web pre-fills both tabs from the contract-state template (e.g. SC: Posting Signs, Approaches, Profiles, …).

- Root cause: log seeding (`seedEntriesFromTemplate`) read a hardcoded fallback list (`templateData.ts`) that has no SC inventory entries, and the category picker only had categories after a manual sync.
- Fix: the field app now caches the **full template entries** pulled from `/api/templates` in a new local `template_entries` table, and seeds new logs from that — so Inventory entries (with their categories, DSO, descriptions) are pre-populated grouped exactly like the web. The hardcoded list remains only as a first-launch (never-synced) fallback.
  - `artifacts/field-app/lib/db.ts` — new `template_entries` table (created via `CREATE TABLE IF NOT EXISTS`, no data reset).
  - `artifacts/field-app/lib/categoriesDb.ts` — `getTemplateEntriesFromDb` / `upsertTemplateEntries`.
  - `artifacts/field-app/lib/sync.ts` — `pullTemplateCategories` → `pullTemplates`, now caches full entries + categories from one fetch.
  - `artifacts/field-app/lib/logsDb.ts` — `seedEntriesFromTemplate` seeds from synced entries first, hardcoded fallback otherwise.
  - `artifacts/field-app/context/SyncContext.tsx` — pull logs and templates independently so a log-pull failure no longer blocks caching templates.
- Each seeded entry's category remains editable via the existing dropdown. **Note:** seeding runs at log creation, so existing logs are not retroactively re-populated — sync once to cache the template, then create a new log to see the pre-filled Inventory tab.

### Added — Swipe left to delete a log from the phone

On the Inspection Logs screen, swipe any row left to reveal a red **Delete** button. Tapping it shows a confirmation: *"Delete log from phone? This removes the log from your phone only. If it was already synced, it stays on the website."* Confirming deletes the log and all its entries from the local SQLite database — the server copy is untouched.

- `artifacts/field-app/lib/logsDb.ts` — new `deleteLog(id)`: deletes `photo_entries` then `photo_logs` locally; intentionally does not enqueue a server-side delete.
- `artifacts/field-app/hooks/useLogs.ts` — `removeLog(id)` wraps `deleteLog` and refreshes the list.
- `artifacts/field-app/components/LogCard.tsx` — wrapped with `ReanimatedSwipeable`; right-swipe reveals a full-height red Delete button that fades in as you pull; tapping shows the Alert confirmation.
- `artifacts/field-app/app/(tabs)/index.tsx` — passes `onDelete` to each `LogCard`.

### Added — Attach a photo while editing an entry (camera or photo library)

The entry edit sheet (opened when you tap any inventory or defect entry) now has a **Photo** section below the "Required photo" toggle.

- When no photo is attached: two large buttons — **Camera** (tap to take a new photo) and **Choose Photo** (pick from the device library).
- When a photo is selected: a full-width preview thumbnail. A **Replace** button lets you swap it. A "Pending upload" badge appears until the photo syncs.
- Saving the entry with a new or replaced photo commits it to the local DB and queues the upload automatically (same sync path as the existing row-level photo buttons).
- `artifacts/field-app/components/EntryEditSheet.tsx` — new photo state, `takePhoto`/`pickPhoto` handlers, photo section UI, photo DB write on save.

### Fixed — Inventory category showed a free-text box instead of a dropdown

The Inventory entry's Category field fell back to a plain text box (no dropdown) whenever the deduped `template_categories` cache had no inventory rows — which happens when a device last synced before the contract's template gained inventory entries (e.g. SC's inventory was added server-side after an earlier sync that only had defects).

- `artifacts/field-app/hooks/useCategories.ts` — `useTemplateCategories` now derives categories from the cached full `template_entries` table as a secondary source before falling back to the hardcoded list. Both tables are populated by the same template sync, so one **Sync** now reliably powers the dropdown for inventory and defects on existing and new logs.
- The dropdown still requires the template to have been synced at least once; if the contract's template changed on the server (new inventory categories), tap **Sync** again to pull them.

### Fixed — Voice transcription & photo upload broke under expo-file-system SDK 54 (deprecated `readAsStringAsync`)

On iOS, voice dictation failed with "Transcription failed — Method `readAsStringAsync` imported from 'expo-file-system' is deprecated."

- Root cause: in Expo SDK 54 (`expo-file-system` 19.x), the classic functions (`readAsStringAsync`, `getInfoAsync`, `uploadAsync`, `FileSystemUploadType`, …) were removed from the package's main entry point and now **throw** a migration error directing callers to `expo-file-system/legacy`. The error message is surfaced to the user as the transcription failure.
- Fix: import the classic API from `expo-file-system/legacy` instead of `expo-file-system`.
  - `artifacts/field-app/hooks/useVoiceTranscribe.ts` — reads the recorded audio as base64.
  - `artifacts/field-app/lib/sync.ts` — photo compression/upload (`getInfoAsync`, `uploadAsync`) used the same deprecated functions and would fail identically; migrated all three dynamic imports.
- No behavior change beyond the import path; the legacy API is a drop-in for these functions. **Requires rebuilding/republishing the field app to take effect on devices.**

### Fixed — Voice transcription failing only in production (missing ffmpeg)

Voice dictation worked in development but returned "Transcription failed" in the deployed app.

- Root cause: the iPhone records audio as **M4A (MP4 container)**. The server's `ensureCompatibleFormat` ran every non-wav/mp3 clip through **ffmpeg** to convert it to WAV. ffmpeg is present in the Replit dev environment but is **not bundled in the autoscale deployment** (only declared modules ship), so `spawn("ffmpeg")` failed with ENOENT in production.
- Fix: pass m4a/mp4/webm/ogg straight to OpenAI's `gpt-4o-mini-transcribe`, which accepts them natively — no conversion needed. ffmpeg is now only a last-resort fallback for truly unknown formats. This removes the production dependency entirely and is faster.
- Changed in `lib/integrations-openai-ai-server/src/audio/client.ts` (the package the API server actually imports, `@workspace/integrations-openai-ai-server/audio`): `ensureCompatibleFormat` now returns the detected format for all OpenAI-supported containers; `speechToText`/`speechToTextStream` accept `mp4`/`ogg`. **Requires re-publishing the app to take effect in production.**

---

### Fixed — Voice dictation "Failed to prepare recorder" on iOS

Voice-to-text in the field app failed with *"Could not start recording … Audio recording error: Failed to prepare recorder"* on iPhone.

- Root cause: `RecordingPresets.HIGH_QUALITY` requests **2 channels (stereo)**, but the iPhone built-in microphone is **mono**, so `AVAudioRecorder.prepareToRecord()` returned `false`.
- Fix: record in **mono** (`numberOfChannels: 1`) via a `VOICE_RECORDING_OPTIONS` override in `useVoiceTranscribe.ts`. Mono is also ideal for speech-to-text and halves upload size.
- Also corrected the iOS audio-session lifecycle: `setAudioModeAsync({ allowsRecording: true })` → `setIsAudioActiveAsync(true)` → `prepareToRecordAsync()` → `record()`, with the session deactivated (`setIsAudioActiveAsync(false)`) after stop/cancel/error so other audio can resume.

---

### Added — AI rewrite button for defect descriptions

Defect entries in EntryEditSheet now show a **✦ sparkle button** next to the mic button in the Description label row.

- Tapping ✦ sends the current description (plus location and looking direction as context) to a new `POST /api/rewrite-description` server endpoint, which calls OpenAI `gpt-5-mini` and returns a technically precise rewrite. The returned text **replaces the description field immediately** (one tap — no preview or confirmation step). Offline, the rewrite is queued and applied on the next sync.
- The button is disabled while the description is empty, while a rewrite is in progress, or while voice recording is active. A spinner replaces the ✦ icon during the request.
- Errors surface inline below the description field (same pattern as voice transcription errors).
- The **AI Rewrite Prompt** section in Settings (above Custom Categories) lets inspectors customize the system prompt. The default instructs the model to produce concise, technically accurate bridge inspection notes using standard terminology. Changes are persisted in AsyncStorage and a green "Saved ✓" badge confirms the save.

New files: `artifacts/field-app/lib/rewritePrompt.ts`, `artifacts/field-app/hooks/useRewritePrompt.ts`, `artifacts/field-app/hooks/useRewriteDescription.ts`, `artifacts/api-server/src/routes/rewrite.ts`.

---

### Changed — Photos Working: log links show team name + photo count

Log links in the entry toolbar (e.g. "187 entries …") now display the team member name instead of the log title, followed by the number of photos assigned in that log in parentheses — e.g. `KLR (23)`. Falls back to the log title if no team is set.

---

### Changed — 4-panel header restructure (Photos Working)

**Drop Zone promoted into the grid.** The full-width Photo Drop Zone section that previously sat below the collapsible requirements card has been removed. The Drop Zone is now Panel 1 of the always-visible 4-panel grid (Drop Zone / Required Aspect Ratio / Max Size / Date & Time Stamp), so all controls appear in one scannable row. The upload button, import-below link, download-all, and clear actions are compacted into Panel 1 alongside the drag-drop target.

**Top action row is conditional.** The Fix all / show-hidden / unassigned-count row only renders when at least one of those states is relevant (one or more photos need correction, or hidden/unassigned counts are non-zero), keeping the page minimal when no corrections are needed.

---

### Fixed — Photos Working: three bugs (resize, prefix matching, clear photo)

**1. Resize now maximises quality — file lands as close to the limit as possible.**
The previous algorithm accepted the first attempt that came in under the target, which could produce files far smaller than needed (e.g. 400 KB when the limit was 1.2 MB). The new algorithm performs a binary search over dimension scale (at fixed quality 0.92) to find the *largest* file that still fits. The search converges in ≤14 iterations; a quality-reduction fallback handles the rare case where even the smallest scale is still over the limit.

**2. Prefix-gated auto-matching now works reliably.**
`handleFiles` and `tryAutoAssign` previously read the log list from the React Query cache via `queryClient.getQueryData(getListPhotoLogsQueryKey())`. That cache is empty when photos are dropped right after page load, so `logPrefix` silently became `""` and all files matched regardless of prefix. Both callbacks now read `activeLogs` directly from the component closure (added to `useCallback` dependency arrays), which is always populated from `useListPhotoLogs()`.

**3. "Clear photo" × button now works.**
`handleClearPhoto` sends `{ photoUrl: null }` via PATCH. The generated `UpdatePhotoEntryBody` Zod schema previously had `photoUrl: zod.string().optional()`, so `null` failed server-side validation and returned 400 silently. Fixed by updating `PhotoEntryUpdate` in the OpenAPI spec to `type: ["string", "null"]`, re-running codegen, and restarting the API server.

---

### Fixed — photoPrefix/photoPad not persisting across page visits

**Root cause:** `GetPhotoLogResponse` Zod schema was missing `photoPrefix` and `photoPad` fields even though they existed in the DB and were saved correctly by `PATCH`. The API server uses `GetPhotoLogResponse.parse()` to serialize the response — Zod strips unknown keys, so the two new fields were silently dropped before reaching the client. On revisit the component re-read an undefined value and reset to defaults.

**Fix:** Added `photoPrefix` and `photoPad` to `PhotoLogWithEntries` in the OpenAPI spec (the schema backing `GET /photo-logs/:id`), re-ran codegen, and restarted the API Server so the rebuilt bundle picks up the new schema.

### Changed — Photos Working: Photo column shows formatted filename

**Formatted photo identifier.** The "Photo / #" column in the flat entries table now shows `{prefix}{padded-number}` (e.g. `CER0133`) instead of just the raw number. This matches the physical file naming convention and makes it easy to identify which file to drag into each row. When a prefix is set, the raw number appears as a small sub-label below the formatted name. Clicking the cell still opens the inline editor for the raw number.

**Thumbnail pre-match label formatted.** The `→ CER0133` label under thumbnails in the drop zone also uses the same format when a prefix and pad are set.

---

### Added — Per-log photo prefix and zero-pad width

**`photoPrefix` and `photoPad` columns.** `photo_logs` DB table now carries `photo_prefix` (text, default `""`) and `photo_pad` (integer, default `3`), stored server-side per log. Previously the prefix lived only in component state. Both fields round-trip through the OpenAPI spec (`PhotoLog`, `PhotoLogInput`, `PhotoLogUpdate`) and are updated via `PATCH /api/photo-logs/:id`.

**Editor seeded from server.** The Photo Log Editor seeds its `photoPrefix`/`photoPad` state from the fetched log on load, not from localStorage, so prefix settings survive across devices and sessions.

**Zero-padded auto-fill.** The photo-counter auto-fill (double-click a Photo # cell) now zero-pads the stored value using `photoPad`, e.g. `photoPad=3` → `"001"`, `"002"`, …

---

### Changed — Drop zone UX refinements (Photos Working)

**Collapsible requirements panel.** The PHOTO REQUIREMENTS card now has a chevron toggle button; clicking collapses/expands the 3-panel grid while the Fix all / show-hidden / unassigned-count controls stay visible in the header row.

**Removed toolbar clutter.** "Auto-select best" (burst-pair scoring) and "Crop selected" buttons removed from the drop zone header — the per-panel Crop and Fix all controls cover these workflows more clearly.

**Import photos below creates entries.** Clicking **import photos below** now calls `useCreatePhotoEntry` once per staged photo (with `photoUrl` set, `entryType: "inventory"`, `sortOrder` after the current max), then removes each photo from the drop zone. Previously it tried to pattern-match filenames to existing rows; now it always produces new rows in the first selected log.

---

### Added — Photo Requirements bar + order-enforced corrections (Photos Working)

**3-panel requirements header.** The `/photos/:structureId` page now has a collapsible **Photo Requirements** card with three correction panels: (1) Required Aspect Ratio + Crop, (2) Max Size (MB) + Resize, (3) Date & Time Stamp Required + Apply Stamp, followed by a full-width **Photo Drop Zone** below.

**Per-template presets + last-used memory.** Requirements seed from the structure's template preset (per state) and are remembered across sessions in localStorage (`photo-log:requirements:last`). Changes persist immediately.

**Order-enforced correction flow.** Corrections must run CROP → RESIZE → STAMP. Resize is locked until the aspect-ratio requirement is satisfied; stamp is locked until resize is satisfied. A **Fix all** button runs the full pipeline in order (`handleFixAll`).

**Aspect-ratio compliance.** One-click auto center-crop to the required ratio for all non-compliant photos (`autoCropToRatio` + `handleAutoCrop`), plus manual per-photo crop — `CropModal` now defaults to the required ratio via `initialRatio`.

**Orientation warning + rotate.** A portrait photo where a landscape ratio is required (or vice-versa) raises a warning with a **Rotate** action (`rotateAndUpload` + `handleRotate`).

**Photo dimensions captured.** `StagedPhoto`/`PersistedEntry` now carry `width`/`height`, captured on add and lazy-loaded on restore, used for aspect/orientation checks.

**Backend template fields.** Added `requiredAspectRatio` (text) and `dateStampRequired` (boolean) to the `photo_log_templates` schema, OpenAPI `Template`/`TemplateUpdate`, and `PUT /api/templates/:id`; reuses existing `maxPhotoSizeKb`. New editors added to the Settings template page (aspect-ratio dropdown, max-size, stamp-required checkbox).

---

## 2026-05-31 (patch 32)

### Added — Manual photo sync with size control (Expo field app)

**Manual-only sync.** Removed all auto-sync from `context/SyncContext.tsx` — no sync on reconnect, on mount, or on a timer. Nothing leaves the device until the user taps **Sync Now**. Connectivity is still tracked for display, and the pending-count badge still refreshes on a timer.

**Pre-sync size confirmation.** The Sync tab (`app/(tabs)/sync.tsx`) now computes the total size of all queued photos (`getPendingPhotoStats` in `lib/sync.ts`) and, when photos are pending, shows a confirmation modal with the total data size, a Wi-Fi suggestion, and two choices: **Reduce to agency size & sync** or **Sync at full quality**. The pending-badge banner (`components/SyncBanner.tsx`) now routes to the Sync tab instead of triggering a raw sync, so the confirmation always runs.

**Per-template photo size target.** Added `maxPhotoSizeKb` to the template:
- DB column `max_photo_size_kb` on `photo_log_templates` (`lib/db/src/schema/templates.ts`).
- Added to `Template` + `TemplateUpdate` in the OpenAPI spec and accepted by `PUT /api/templates/:id`.
- New **Max photo size (KB)** input in the web Settings template editor (`artifacts/photo-log/src/pages/settings.tsx`). Blank = full quality.

**Compression at sync time.** When the user chooses "reduce", `lib/sync.ts` fetches `/api/templates`, maps each log's `state` (template id, normalized so `TX-NSTM`/`TX - NSTM` match) to its `maxPhotoSizeKb`, and compresses each photo toward that target (stepping JPEG quality and dimensions, never upscaling) via `expo-image-manipulator` before upload. Falls back to a 1500 KB default when no template target is found.

### Fixed — Undeclared Expo dependency

`expo-file-system` was used by `lib/sync.ts` but not declared in `artifacts/field-app/package.json` (only present transitively), which can break Metro resolution under pnpm's isolated `node_modules`. Declared `expo-file-system` and added `expo-image-manipulator` as proper dependencies.

### Fixed — Expo Go "Failed to download remote update" on a fresh device

The on-device error was `java.io.IOException: Failed to download remote update` — Expo Go fetched the manifest fine but the JS bundle download timed out. **Confirmed root cause:** the dev bundle is ~16 MB and a *cold* Metro build takes ~25 s. On a fresh device (no cached bundle) the phone requests the bundle, Metro spends ~25 s building it from scratch, and the connection through the Replit proxy times out before the build finishes. A device that had previously loaded the app worked because it still had an older bundle cached. Verified by fetching the bundle through the proxy: cold = HTTP 200, 16 MB, 25 s; second (warm) fetch = 0.74 s.

Fix: pre-warm Metro's bundle cache so the first device request is served from cache instead of triggering a 25 s cold build. **Do not clear Metro's cache (`node_modules/.cache/metro`, `.expo`) unless necessary** — clearing it forces the slow cold build that causes this timeout. Metro persists its cache across workflow restarts, so once warm it stays fast.

While diagnosing, also aligned the entire expo package set to one consistent SDK 54 patch via `expo install --fix` (`expo` `54.0.35`, `expo-file-system` `19.0.23`, `expo-image-manipulator` `14.0.8`, `expo-font` `14.0.12`, `expo-router` `6.0.24`); this cleared `expo-doctor`'s version-mismatch warning but was not the cause of the download error. (An earlier interim pin of `expo-file-system` to `19.0.22` was reverted.)

---

## 2026-05-31 (patch 31)

### Fixed — Expo field app: photo uploads

**Root cause:** `uploadPhoto` in `lib/sync.ts` called `POST /api/storage/upload` (endpoint does not exist) and constructed `new File([localUri], ...)` which embeds the path string as file content instead of the actual image bytes.

**Fix:** Rewrote `uploadPhoto` to use the correct two-step presigned-URL flow:
1. `POST /api/storage/uploads/request-url` with `{ name, size, contentType }` — uses `expo-file-system` `getInfoAsync` for the real file size.
2. PUT the actual file bytes to the returned `uploadURL` using `expo-file-system` `uploadAsync` with `BINARY_CONTENT` upload type.

The 5 stuck `upload_photo` sync ops will retry automatically on the next sync.

---

## 2026-05-31 (patch 30)

### Fixed — Expo field app: entry sync, icons, and full entry management

**Sync failures (`lib/sync.ts`, `lib/logsDb.ts`):** `POST /entries` was returning 400 because the mobile client sent `location: null` / `looking: null`, but the OpenAPI contract types those fields as required strings (not nullable). The `create_entry` sync op now stores only `{ localEntryId, localLogId }` and reads the live entry from the DB at flush time via a new `entryToInput` helper that omits any null `location` / `looking` / `dso` fields. This also makes sync resilient to edits made between entry creation and sync (no stale snapshot). `apiFetch` now returns `null` on `204 No Content` instead of throwing on an empty body.

**Icons rendering as rectangles with an X (`app/_layout.tsx`):** The Feather glyph font was never loaded. Added `...Feather.font` to the `useFonts` call so icons render before first paint.

**Missing photo-log functionality (`app/log/[id].tsx`, new `components/EntryEditSheet.tsx`, `components/EntryRow.tsx`, `lib/logsDb.ts`, `lib/syncQueue.ts`):**
- **Add blank entries** — a floating "Add Entry" button creates a blank row in the active tab and opens the edit sheet to fill it in.
- **Grouping by category** — the detail screen now uses a `SectionList` grouped by category with sticky headers, matching the desktop layout.
- **Edit / duplicate / delete** — tapping a row opens an edit sheet (category, description, location, looking, required). The sheet includes Duplicate (copy an existing entry) and Delete actions.
- New `logsDb` mutations: `getEntry`, `createEntry`, `duplicateEntry`, `updateEntry`, `deleteEntry`. Added a `delete_entry` sync op type with a handler that calls `DELETE /photo-logs/:logId/entries/:id`; deleting an unsynced entry cleans itself up because the pending `create_entry` op self-dequeues when its entry no longer exists.

---

## 2026-05-29 (patch 29)

### Fixed — Expo field app: template selection now seeds entries immediately

**Root cause:** `createLog` only inserted the log row; it never inserted any entries. Choosing a template stored a `state` string but nothing was written to `photo_entries`, so the log detail screen was always empty.

**Template data (`lib/templateData.ts`):** Added a new file embedding the same NCDOT (64 entries), TxDOT (9), TxDOT NSTM (20), and SCDOT (7) template definitions used by the web app. Each entry carries `category`, `description`, `looking`, `location`, `sortOrder`, and `entryType`.

**Entry seeding (`lib/logsDb.ts` — `seedEntriesFromTemplate`):** After inserting the log row, `createLog` immediately calls `seedEntriesFromTemplate(id, data.state)`, which writes every template row to `photo_entries` (marked `dirty=1, synced=0`) and enqueues a `create_entry` sync op for each one.

**Entry sync (`lib/sync.ts` — `create_entry` handler):** Added a handler for the `create_entry` op type. It looks up the log's `server_id`; if the log hasn't synced yet it skips and retries next cycle (ordering is automatic). Once the log has a server ID it POSTs to `POST /api/photo-logs/:logId/entries` and writes the returned server ID back to the local row.

**NewLogSheet UI:** Simplified template selection from the 2×2 card grid to compact rounded pill buttons (`flexWrap` row). Selected pill fills with primary color; unselected is card background. "Create Log" button is disabled (muted) until a template is chosen.

---

## 2026-05-28 (patch 28)

### Fixed — Expo field app: "Text strings must be rendered within a `<Text>` component" crash + template picker

**Crash fix (`[id].tsx`):** `log.dirty` is a SQLite integer (`0` or `1`), not a boolean. `log.dirty && !log.synced` evaluates to `0` when the log is clean, and `{0 && (...)}` renders the number as a bare text string in a View — which React Native rejects. Fixed by casting: `!!log.dirty && !log.synced`.

**Template selection (`NewLogSheet`):** Replaced the plain "State" text input with a 2×2 grid of tappable template cards (NCDOT, TxDOT, TxDOT NSTM, SCDOT). Tapping a card selects it (highlighted border + tint), tapping again deselects. The "Create Log" button is greyed out with "Select a template to continue" until a template is chosen, then shows the template name. Title placeholder also updates to hint at a sensible log title for the selected template.

---

## 2026-05-28 (patch 27)

### Fixed — Expo field app: DB not initialized crash on LogsScreen (and useLog)

**Root cause (continued from patch 26):** `useLogs` and `useLog` hooks both fire a `useEffect` on mount that calls `getLogs()` / `getLog()` / `getEntries()` → `getDb()`. Because hooks cannot be called conditionally, they ran before the `if (!ready) return` guard in `LogsScreen` could short-circuit rendering.

**Fix:** Both hooks now consume `useDb()` and guard their `refresh` callbacks — if `!ready` the callback returns immediately. Because `refresh` is memoized on `ready`, the effect re-runs automatically once the DB opens and loads data normally.

---

## 2026-05-28 (patch 26)

### Fixed — Expo field app: DB not initialized crash on launch

**Root cause:** React fires child `useEffect`s before parent `useEffect`s. `SyncProvider` (child) was calling `getPendingCount()` → `getDb()` in its mount effect before `DbProvider` (parent) had run `initDb()`.

**Fix:** `SyncProvider` now imports `useDb()` and gates all DB-touching code behind the `ready` flag. `refreshPending` and `doSync` are both no-ops when `!ready`. The periodic init effect depends on `[ready]` so it only starts — and the 30-second poll interval only begins — once the database is fully open.

---

## 2026-05-28 (patch 25)

### Changed — Photos Working: sticky table header + pagination

**Sticky column header:** Changed the page root from `min-h-screen` (document scroll) to `h-screen overflow-hidden` with `overflow-hidden` on `<main>`. The table's inner `flex-1 overflow-auto` div is now the scroll container, making `sticky top-0` on the `TableHeader` actually stick while scrolling through rows.

**Pagination:** Defaults to 25 rows per page. Controls added:
- "Rows: 10 / 25 / 50 / All" selector in the filter toolbar
- Footer row below the table showing range ("1–25 of 61") with « ‹ page/total › » navigation
- Page resets to 1 on tab change, category filter change, or sort column/direction change
- "Select all" checkbox now scopes to the current page only; row numbers remain globally correct across pages (page 2 starts at 26)

---

## 2026-05-28 (patch 24)

### Changed — Photos Working: drop-time matching, manual-only scoring, Auto Select Best overhaul

**Match on drop (before upload):**
When photos are dropped into the zone, the app immediately scans the selected log entries in the query cache and attempts to match each file by its last filename number to an entry's Photo #. No upload is needed for this step. Files that match show a small green `→ #N` label below their filename thumbnail.

**No-match warning panel:**
If none of the dropped files matched any log entry, an amber warning banner appears below the drop target. It shows two columns side-by-side — all Photo #s present in the log entries, and all dropped filenames — so the discrepancy is immediately visible. The banner can be dismissed with ✕.

**Quality scoring is now fully manual:**
`analyzeQuality` is no longer called automatically at any point (not on drop, not after upload). Scores only appear after the user clicks "Auto Select Best."

**Auto Select Best — score first, then select:**
Clicking "Auto Select Best" now:
1. Scores all unscored photos in parallel (shows "Scoring…" spinner on the button while running).
2. After all scores are in, finds "burst pairs" — photos with a capture timestamp within 15 seconds of each other (typical burst/multi-shot sequences) — and hides the lower-quality photo from each pair.
The button is always visible when 2+ photos are staged (not gated on pre-existing scores). When burst pairs are detected (after scoring), the count is shown next to the button label.

---

## 2026-05-28 (patch 23)

### Changed — Photos Working: deferred quality scoring + last-digit filename matching

**Scoring deferred until after assignment:**
Previously, `analyzeQuality` ran immediately when photos were dropped into the dropzone (blocking the UI with spinning score indicators). It now runs only after each photo has been uploaded *and* auto-assignment has been attempted — so the score appears as part of the upload flow rather than on every local preview.

**Auto-match uses last numeric run in filename:**
`extractFilePhotoNums` previously collected *all* numeric groups in the filename (e.g. `12-102-0271-14-450_0048.jpg` → [12, 102, 271, 14, 450, 48]), which could match the wrong entry or produce false positives against structure-ID digits. It now returns only the **last** numeric run (`48`), which is where photo numbers conventionally appear at the end of camera filenames.

---

## 2026-05-28 (patch 22)

### Changed — Export PDF: redesigned to match current app layout

The Export PDF output now mirrors the actual photo log editor layout instead of a generic flat table.

**Structure:**
- **INVENTORY PHOTOS** section followed by **DEFECT PHOTOS** section, each with their own table.
- Within each section, entries are **grouped by category** with a bold shaded header row per group — matching the in-app grouping.
- If a section has no entries it is omitted entirely.

**Columns per section:**
- Inventory: Photo # (Start), End # (if not hidden), Location (if not hidden), Description, Looking (if not hidden), Req.
- Defect: FUA (if not hidden), Photo # (Start), End # (if not hidden), Category, Location (if not hidden), Description, Looking (if not hidden).

**Hidden columns** are respected: the export reads the same `hiddenColumns` settings as the editor (photoEnd, invLocation, invLooking, defFua, defLocation, defLooking).

**Header block** — cleaner two-row metadata layout: Structure ID, Date, Team, Camera, Sheet on the first row; Orientation, Upstream/Flow Direction, Lat/Lon on the second.

---

## 2026-05-28 (patch 21)

### Changed — PDF import: entry type (Defect/Inventory) per row

Unmatched rows in the PDF import dialog now default to **Defect** (since they don't correspond to any pre-loaded inventory entry). Matched rows stay as Inventory.

- A **Type** column is shown for each new row with a clickable badge — orange **Defect** or green **Inventory**. Click to toggle an individual row.
- A **bulk link** under the Type column header ("all → Inventory" / "all → Defect") flips all new rows at once.
- When a blank row is manually matched to an existing entry via the "Match to entry…" dropdown, its type automatically becomes Inventory. Clearing the match reverts it to Defect.
- The resolved `entryType` is written to the database when entries are created, so they appear under the correct tab in the editor.

---

## 2026-05-28 (patch 20)

### Changed — PDF import: dash splitting, skip button, manual entry matching

**Photo number dash splitting** — if a parsed photo number contains a dash (e.g. `008-012`), the left side is stored as Photo # Start and the right side as Photo # End. Both are applied when updating or creating entries.

**Skip button** — each row in the import dialog now has an X button on the right. Clicking it marks the row as skipped (dimmed). If the row is already skipped, the button shows a restore/undo icon to bring it back. The header checkbox continues to work for bulk select/deselect.

**Manual entry matching** — rows that have a photo number but no description (cannot be auto-matched) now show a "Match to entry…" dropdown in the Status column. Selecting an existing inventory entry from the dropdown links that row to it as an Update instead of a New row. The dropdown only shows entries not already claimed by another import row.

---

## 2026-05-28 (patch 19)

### Changed — Import Excel: update existing template option

The **Import Excel** button on the Settings page now shows a dialog after parsing the file, instead of immediately creating a new template.

The dialog shows the number of rows parsed and offers two modes:

- **New template** — creates a fresh template (same as before); the name field is pre-filled from the Excel file's Info sheet and is editable.
- **Update existing** — pick any existing template from a dropdown; its entries, FUA label, and column visibility settings are fully replaced with the imported data. A warning note is shown since this action cannot be undone.

The Apply button is labeled accordingly ("Create Template" or "Update Template"). Cancelling the dialog discards the parse result without making any changes.

---

## 2026-05-28 (patch 18)

### Changed — Photo Log Editor: DSO removed, Add Row dialog, responsive rows

**DSO column removed** from the photo log editor table and `computeColSpan`. The value is still stored on entries (used for DSO sorting in Photos Working) but is no longer shown in the editor table.

**Add Row replaced with dialog.** The inline quick-add form rows that lived at the top of the Inventory and Defect tables have been removed. A single **"+ Add Row"** button now lives in the tab bar. Clicking it opens a modal dialog with labeled fields (Photo # start/end, description, location, looking; plus FUA checkbox and Category for defect rows). On mobile the button label collapses to "+ Add". Submitting via Enter or the dialog button adds the row and closes the dialog.

**Responsive row layout.** `SortableRow` now renders two different layouts:
- **Desktop (≥ sm)**: original multi-column table cells, each marked `hidden sm:table-cell`.
- **Mobile (< sm)**: a single full-width card cell (`sm:hidden colSpan=99`) — drag handle on the left, description as the main text, photo number top-right, location + looking as small muted text below, action buttons stacked on the far right. Defect rows show the category input inline.

The table `<TableHeader>` is also hidden below the `sm` breakpoint (`hidden sm:table-header-group`) since it's meaningless without the column layout.

---

## 2026-05-28 (patch 17)

### Changed — Photo upload flow: deferred batch upload

Photos dropped or selected in Photos Working are no longer uploaded immediately. Instead they appear instantly as local previews with a subtle upload icon overlay, and EXIF/quality analysis runs client-side right away. A prominent **"Upload N photos"** button in the toolbar sends all pending photos to the server in one batch. The button shows a spinner and disabled state while any upload is in flight.

- `handleFiles` no longer calls `uploadFile`; it only creates preview blobs and kicks off EXIF + quality tasks locally.
- New `handleUploadAll` callback marks all pending photos as uploading, then fires `uploadFile` + `tryAutoAssign` for each.
- `DropZone` gains an `onUploadAll` prop; the upload button renders only when there are pending or in-flight photos.
- Pending-state thumbnails show a translucent Upload icon overlay so the user can see what hasn't been sent yet.
- Crop button is now gated on `!!photo.objectPath` — can't crop before a photo is uploaded.

### Changed — Device Camera → Device Gallery (photo-log-editor)

The "Device Camera" input method in the Photo Log Editor is now gallery-only.

- **Removed**: the "Capture" button and the `<input capture="environment">` hidden input that previously forced native camera access.
- **Single "Gallery" button** shown when a row has no photo; tapping opens the device photo library.
- When a photo is already assigned, tapping the thumbnail opens the gallery for replacement.
- Input Method toggle label changed from "Device Camera" → **"Device Gallery"**.
- Hint text updated: "Tap a row's gallery button to choose and upload photos from your device".

---

## 2026-05-28 (patch 16)

### Added — Template Excel export / import

Templates can now be backed up and restored as `.xlsx` files directly from the Settings page.

- **Export**: hover over any template pill and click the new download icon. Downloads `template_<Name>.xlsx` immediately — no dialog required.
- **Import**: click "Import Excel" next to "New Template". Pick a previously exported file; a new template is created with the full name, FUA label, hidden-column settings, and all inventory + defect rows restored. Import never overwrites an existing template.
- The workbook contains three sheets:
  - **Info** — template name, FUA label, and the six hidden-column flags
  - **Inventory** — DSO, Category, Description, Looking, Location, Required columns
  - **Defects** — DSO, Category, Description, Location, FUA columns
- Files exported from dev can be imported directly into production (or vice versa).

---

## 2026-05-27 (patch 15)

### Added — Photo end # range guard

`validatePhotoRange` helper added to the Photo Log Editor. Any attempt to save a Photo # (End) value more than 5 higher than Photo # (Start) is blocked with a clear alert explaining the span and entry count. Applies in three places: the inventory quick-add row, the defect quick-add row, and the inline edit cell on existing rows.

### Changed — Photos Working merge deduplication

When multiple logs for the same structure are merged in the Photos Working page, blank rows (no photo assigned) whose description matches a row that is already populated (has a photo assigned) are now hidden from the combined view. Rows with no description, and all populated rows, are always kept. Deduplication is skipped when only a single log is active.

---

## 2026-05-27 (patch 14)

### Changed — Photo Log Editor mobile layout

- **Header bar**: Tightened padding on small screens (`px-3 py-2` on mobile, `px-6 py-4` on desktop). "Rename Files" and "Import PDF" buttons are hidden on mobile (desktop-only workflows). "Export PDF" becomes an icon-only button on mobile. Summary stats (Total / FPD) hidden on mobile. Title no longer has a fixed `min-w` so it truncates cleanly instead of overflowing.
- **Main content padding**: Reduced from `p-6` to `p-3` on mobile, `p-6` on desktop.
- **Photo counter**: "Double-click a Photo # cell to stamp & advance" hint text hidden on mobile to save space.
- **Nav**: "Photos Working" and "Settings" tabs remain hidden on mobile (carried forward from patch 13).

---

## 2026-05-27 (patch 13)

### Changed — Inspection Info section font

Removed `font-mono` (monospace) from the Inspection Info header fields (bridge ID, inspector, date, etc.) so they now render in the same sans-serif typeface as the description and other table cells.

### Changed — Photo # column renamed to Photo # (Start)

The "Photo #" column in the Photo Log Editor is now labelled "Photo # (Start)" to distinguish it from the new end-of-range field.

### Added — Photo # (End) column

A new optional "Photo # (End)" column has been added to the Photo Log Editor. When filled in, it specifies the last photo number in a consecutive range for that entry. The column is hidden/shown via the template "Hide columns" toggle (Settings page → Photo # (End)) — same pattern as Location and Looking.

- The `photo_end_number` column has been added to the `photo_entries` database table.
- When an entry has both Photo # (Start) and Photo # (End) set (both parseable integers, End > Start), the Photos Working view expands that entry into one row per photo number in the range. All expanded rows share the same description, category, and location from the original entry. This makes it easy to see and assign photos across numbered sequences.

---

## 2026-05-27 (patch 12)

### Fixed — Templates now sync immediately across all devices

Previously, React Query cached templates for 5 minutes (`staleTime: 5min`). This meant after saving changes on one device, the other device could show stale data for up to 5 minutes — including stale template names. `staleTime` is now `0`, so every window focus and page navigation triggers a fresh fetch from the server. Any device sees changes within seconds of another device saving.

### Added — Template version counter

Each template now has a version number (starting at `v1`) that increments every time the template is saved — either a name/settings change or an entry list save. The version is visible:
- On each template tab button (e.g. `NC — NCDOT v3`)
- In the info bar below the tabs (e.g. `NC — NCDOT · 67 rows · v3`)

If both devices show the same version number, they are on the same copy of the template. If they differ, the higher number is the current version.

---

## 2026-05-27 (patch 11)

### Fixed — Device Camera photo upload error
- The upload request body sent `{ contentType, fileName }` but the API requires `{ name, size, contentType }`. This caused a 400 error on every camera capture attempt. Fixed to match the API contract.

### Added — Gallery option in Device Camera mode
- Each row in Device Camera mode now shows two buttons: **Capture** (opens the device camera directly) and **Gallery** (opens the photo picker to select an existing image).
- When a photo is already assigned, a small gallery icon button appears next to the thumbnail so you can replace it from your library without having to retake the shot.

---

## 2026-05-27 (patch 10)

### Changed — Templates are now global (server-side)

Templates were previously stored in each device's localStorage, meaning different devices could have completely different template configurations. They are now stored in the PostgreSQL database and served via a new REST API, so all devices share the same templates automatically.

**What changed:**
- New DB tables: `photo_log_templates` (id, name, fuaLabel, hiddenColumns, isBuiltin, sortOrder) and `template_entries` (full row data). On first API call, the four built-in templates (NC, TX, TX-NSTM, SC) are auto-seeded if the table is empty.
- New API routes: `GET /api/templates`, `POST /api/templates`, `PUT /api/templates/:id`, `DELETE /api/templates/:id`, `PUT /api/templates/:id/entries` (full replace).
- Settings page now reads from and writes to the API via React Query hooks. Save button calls `PUT /api/templates/:id/entries`; rename/FUA label/hidden-column toggles call `PUT /api/templates/:id` immediately.
- Dashboard and offline sync: when a log is created with a template, the full template entry snapshot is embedded in the offline queue op (`templateEntries` field), so sync doesn't need to look up templates and is resilient to template edits between create and sync.
- `template-store.ts` is now a localStorage cache layer. The `useTemplates` hook (called from `SyncManager` in App.tsx) fetches from the API and writes to localStorage on success, keeping synchronous helpers (`getTemplateEntries`, `getTemplateList`) working for offline/sync code.

---

## 2026-05-27 (patch 9)

### Fixed
- **Offline sync — orphaned entries no longer get stuck forever** — previously if a `createLog` op succeeded and was dequeued but the session ended before its `createEntry` ops finished, those entries had a temp `logId` that could never be resolved on the next sync run. They were silently skipped via `continue` but never dequeued, freezing the counter permanently. They are now detected and dequeued with a console warning.
- **Offline sync — periodic auto-retry** — sync now retries automatically every 30 seconds while online and pending ops remain, instead of only on page load or the `online` event. This unblocks stuck queues without requiring a page reload.
- **Offline sync — manual retry button** — when online with pending changes but not actively syncing, the banner now shows an orange "waiting to sync" state with a **"Retry now"** button rather than a spinning blue "Syncing…" that implied work was in progress.
- **Offline sync — accurate sync-in-progress indicator** — the banner now correctly distinguishes between "actively syncing" (blue spinner) and "pending/stalled" (orange alert with retry button) using a module-level `useSyncActive` hook.

---

## 2026-05-27 (patch 8)

### Fixed
- **Offline log creation — template entries now pre-populate immediately** — when creating a photo log offline with a template selected, the editor now shows all template rows right away instead of an empty table. Previously the entries cache was seeded with `[]`; now it is pre-filled with fake entry objects built from the template (same shape as API responses) so the rows are visible and editable while offline. The sync on reconnect creates the real entries on the server as before.

---

## 2026-05-27 (patch 7)

### Added
- **Photo Log Editor — Input Method toggle** — a new "Input Method" card sits above the Photo Counter. Toggle between "Digital Camera" (default) and "Device Camera". In Digital Camera mode, behavior is unchanged (Photo # field + counter). In Device Camera mode, the Photo Counter is hidden and each row shows a "Capture" button; tapping it opens the device's native camera, uploads the photo via object storage, and links it directly to that row's photo slot. Retap a thumbnail to retake. Selection persists to localStorage.

---

## 2026-05-27 (patch 6)

### Changed
- **Photos Working — editable DSO** — the DSO column is now a click-to-edit numeric field (same inline-edit style as photo number and description). Click any `—` or existing value to type a new number; Enter/blur saves, Escape cancels. Saves via `updateEntry` to the database.
- **Photos Working — category editable for all entry types** — the Category column now allows editing for both Inventory and Defect rows. Previously it was read-only plain text for inventory entries. Defect entries still get DSO auto-filled from the template defaults when a known category is typed; inventory entries save category only.

---

## 2026-05-27 (patch 5)

### Added
- **Offline create log** — tapping "Create Log" while offline generates a temporary negative ID, injects an optimistic entry into the React Query cache (both list and individual log views), seeds an empty entries cache, and immediately navigates to the log editor. A `PendingCreateLog` op is queued in IndexedDB.
- **Offline add row** — "Add Defect Row" and "Add Inventory Row" now do an optimistic cache update and clear the form immediately. If offline (or inside a temp log), the new entry is queued in IndexedDB. If online and the API call fails for any reason, the entry is queued for retry automatically.
- **Offline queue** (`src/lib/offline-queue.ts`) — IndexedDB-backed queue (`idb-keyval`) that stores `PendingCreateLog` and `PendingCreateEntry` ops. Exports `enqueue`, `dequeue`, `getPendingOps`, `makeTempId`, `isTempId`, `makeOpId`. Dispatches `offline-queue-changed` events on every write so the banner count stays live.
- **Sync-on-reconnect** (`src/lib/use-offline-sync.ts`) — `useOfflineSync` hook (mounted via `SyncManager` in `App.tsx`) replays the queue in order on `online` events and on mount. Handles temp→real log ID remapping; entries queued against a temp log are re-bound to the real ID after the log is created. Fires `offline-sync-complete` event so the editor auto-redirects from the temp URL to the real one.
- **Pending ops banner** — `usePendingOpsCount` hook tracks IDB queue length reactively. `OfflineBanner` now shows three states: (1) offline + pending ops queued, (2) offline + no pending ops, (3) online + syncing (animated spinner + count).
- **Dashboard offline indicators** — temp logs (negative IDs) show a wifi-off "offline" badge in the title column and have the delete button hidden until synced.
- **Editor offline indicators** — temp log pages show a "⟳ pending sync" badge next to the title. After sync the editor auto-redirects to the permanent URL. Drag-to-reorder and field edits are applied locally for temp logs without an API call.

---

## 2026-05-26 (patch 4)

### Added
- **Per-template column visibility** — Settings now shows a "Hide columns:" bar between the Inventory/Defect tab bar and the template table. Inventory tab exposes Location and Looking toggles; Defect tab exposes FUA? (shown with its renamed label), Location, and Looking toggles. Visibility is saved instantly (no separate Save button needed) into the template's `hiddenColumns` config in localStorage.
- **`ColumnVisibility` type** — new exported type in `template-store.ts` (`invLooking`, `invLocation`, `defLooking`, `defLocation`, `defFua`); stored on `TemplateConfig.hiddenColumns`.

### Fixed
- **Photo log editor respects hidden columns** — the photo log editor (`/logs/:id`) now reads `hiddenColumns` from the active log's template and hides the matching column(s) in the table header, all data rows, and both quick-add rows. The colSpan for group-category headers is also computed dynamically so collapse/expand remains correct.

---

## 2026-05-26 (patch 3)

### Added
- **Inventory quick-add row** — the Inventory Photos tab now has an inline quick-add row at the top (Photo #, auto DSO, Location, Description, Looking, "+ Add Row" button); pressing Enter in the Description field also submits. The old "Add Inventory Row" tab-bar button has been removed.
- **Copy row button** — every row on both Inventory and Defect tabs now has a small copy-icon button (to the left of the delete button). Clicking it duplicates the row with all fields copied except Photo #, appending it at the end of the list.

### Fixed
- **colSpan off-by-one on non-NC inventory group headers** — after the earlier Req column removal the non-NC inventory colSpan was left at 8; corrected to 7.

---

## 2026-05-26 (patch 2)

### Fixed
- **SC template entry migration** — user-created SC templates whose entries all lacked `entryType` and whose categories exactly match the SC defect set (Deck, Beams, Piles/Columns, Pier Caps, Bearings, Joints, Railings) are now automatically migrated to `entryType: "defect"` on next app load via `_withUpgrades` in `template-store.ts`. Fixes all-inventory seeding for manually-created SC logs.
- **FUA? column — Photo Log Editor Defect Photos tab** — the Defect Photos tab in `/logs/:id` now shows a FUA? column header (labelled with the template's configured `fuaLabel`) and a checkbox cell per row, consistent with Settings and Photos Working pages.
- **Category input now visible** — the category combobox in the Defect Photos tab of the Photo Log Editor now renders with a visible rounded border (`border-input bg-background`) instead of the previous transparent/borderless style that made it look hidden.
- **ColSpan corrected** — group-header rows in the Photo Log Editor now span the correct number of columns after adding Category + FUA to the defect tab (NC defect: 8, non-NC defect: 10).

---

## 2026-05-26

### Added
- **SC — SCDOT builtin template** — new built-in template with 7 defect rows (Deck/10, Beams/15, Piles·Columns/20, Pier Caps/23, Bearings/30, Joints/31, Railings/33). Automatically added to existing users' template lists on next app load via `_withUpgrades` migration in `template-store.ts`.
- **`fua` boolean column** — added to `photo_entries` DB table, Drizzle schema, and OpenAPI spec (`PhotoEntry`, `PhotoEntryInput`, `PhotoEntryUpdate`).
- **FUA? checkbox — Settings page (Defect Photos tab)** — each defect template row now has a FUA? checkbox. The column label is click-to-rename (stored as `fuaLabel` in `TemplateConfig`) with an inline edit and pencil hint on hover.
- **FUA? checkbox — Photos Working page (Defects tab)** — when the Defects filter is active a FUA? column appears with an inline checkbox that saves immediately to the DB. Column header shows the template-configured label.
- **Category combobox — Photo Log Editor (Defect Photos tab)** — the Defect Photos tab in `/logs/:id` now shows a "Category" column. Each defect row has an inline combobox populated from the log's template defect categories. Selecting a known category auto-fills the DSO field. The category also controls group membership in the grouped view.
- **Inline category combobox — Photos Working Defects tab** — clicking a category cell in defect-filtered view opens a combobox; selecting a known category auto-saves the DSO along with the category. Options come from the active log's template definition.
- **Defect column order** — Settings defect tab now shows: `# | FUA? | DSO | Category | Location | Description`. Photo Log Editor and Photos Working table when in Defects tab follow the same left-to-right order.
- **Wider DSO input** — DSO input in the Settings template editor widened from `w-16` (64 px) to `w-20` (80 px) to comfortably fit 3-digit values.

### Changed
- `seedEntries` in `dashboard.tsx` now forwards `entryType` and `fua` from template entries to the API, so newly-created logs correctly mark rows as "inventory" vs "defect".
- `TemplateConfig` interface now includes optional `fuaLabel?: string` field.
- `NcTemplateEntry` interface now includes optional `fua?: boolean` field.
- **SC removed from `BUILTIN_IDS`** — the SC — SCDOT template can now be deleted from Settings, allowing users with a pre-existing manually-created SC template to remove the duplicate builtin. The template's entries remain available from `BUILTIN_DEFAULTS` for new users.
- **Template editor category field** — reverted to plain text `CategoryInput` (the combobox was mistakenly placed in the template editor instead of the photo log). Category options in the photo log come from the template definition, not from the template editor itself.

---

## 2026-05-25 (continued, 2)

### Fixed
- **Generate Report button — TDZ crash resolved** — `handleGenerateReport` `useCallback` was placed before the `allEntries` `useMemo` it depended on, causing a `ReferenceError: Cannot access 'allEntries' before initialization` at runtime. Moved `reportProgress` state and `handleGenerateReport` to after `tabCounts` so all referenced variables are initialized first.

---

## 2026-05-25 (continued)

### Changed
- **Auto-select best — button-only, similar pairs only** — the "Auto-select best" button no longer appears for every upload batch. It now only shows when two or more photos were taken within **15 seconds** of each other (i.e. the inspector shot duplicates of the same spot). The button displays a count of similar pairs found (e.g. "Auto-select best (3 similar pairs)"). When clicked, only those pairs are evaluated; unrelated photos are never hidden. Photos without timestamp data (no EXIF, no filename date) are excluded from pairing.

---

## 2026-05-25

### Fixed
- **DSO sort in Photos Working** — sort comparator was reading `sortOrder` (row position) instead of `dso` (the DSO field), causing wrong order when the DSO column was active. Fixed to use `entry.dso` with null-safe fallback to `Infinity` so un-assigned entries sort to the bottom.
- **DSO values not persisting** — API server had been bundled before the `dso` column was added to the Drizzle schema; a restart was required to pick up the new column. DSO values now save and return correctly from the API.

### Changed
- **Create New Log dialog — dynamic template selection** — replaced the hardcoded State dropdown (NC, TX, TX-NSTM, SC, OH, Generic…) with a live Template dropdown that reads from whatever templates exist in Settings. Templates created or copied in Settings now immediately appear as options without any code change. A separate State text field auto-fills from the template name prefix (e.g. "SC - SCDOT" → "SC") and remains editable.

### Added
- **DSO (Default Sort Order) column** — added `dso integer` column to the `photo_entries` DB table, OpenAPI spec, and Drizzle schema. Seeded automatically from the template's `sortOrder` when a log is created. Shown as a read-only column in the Photo Log Editor and used as the primary sort key in Photos Working.
- **TX — Routine template** — corrected `sortOrder` values (DSO 1–9) and descriptions to match the standard TxDOT routine inspection photo sequence across 9 inventory categories.
- **TX-NSTM template** — hardcoded with `sortOrder` 1–20 using paired upstream/downstream direction grouping for fracture-critical inspections.
- **Bulk-delete photo entries** — added checkbox column in Photos Working; selected entries can be deleted in one action.
- **Photo resize** — ability to resize oversized photos to a target file size; file size shown in upload UI.
- **Photo detail modal** — interactive modal for viewing and editing photo details inline.
- **Hide assigned photos from drop zone** — photos already assigned to a log entry no longer appear in the upload drop zone.
- **Template create / copy / rename** — Settings page supports creating a blank template, duplicating an existing one, and renaming any template.
- **Drag-and-drop row reordering in Settings** — template entries can be reordered by dragging; category group order can also be rearranged.
- **Collapsible category groups in Photo Log Editor** — entries grouped by category with expand/collapse controls.
- **Inventory / Defect entry type** — entries can be tagged as Inventory or Defect; separate tabs in the editor filter by type.
- **Persistent crop button** — crop tool remains accessible in the photo editing toolbar without re-selecting.
- **Sequential sort order display** — log editor table shows the current row number alongside the DSO value.
- **Flat photo table view** — alternate view in Photos Working showing all photos in a single flat table.
- **Navigation tabs and Settings page** — added top-nav with Photo Logs, Photos Working, and Settings tabs.
- **Auto photo assignment** — app scans filenames for numeric patterns and matches them to Photo # fields in the log automatically.
- **FPD flag** — specific log types support the FPD (First Photo Defect) flag on entries.
- **PDF import (improved)** — parses both flat-text and fillable AcroForm PDFs; detects Photo #, Location, Looking, Description, and FPD columns; presents a diff/merge view before importing rows.
- **TX-NSTM template (initial)** — added 20-row pre-populated template for fracture-critical inspections.
- **TX template** — added Texas routine inspection template.
- **Tiled card dashboard** — logs grouped by state and structure with collapsible cards.
- **Offline support** — TanStack Query persistence + localStorage caching for field use without a stable connection.
- **PDF import (initial)** — bootstraps a log from an uploaded NCDOT/TxDOT PDF.
- **Separate Photo Log landing and working views** — dedicated pages for log management vs. photo processing.
- **Sort order control** — manual control for adjusting the display order of entries.

---

## 2026-05-21

### Added
- **Tiled card layout for dashboard** — logs grouped by State, collapsible per group, card-based display.
- **Texas photo log template** — initial TX template with TxDOT standard photo sequence.

---

## 2026-05-20

### Added
- Initial public deployment.

## 2026-06-18 — Dashboard "Photos" quick-link

- Added a **Photos** column to the dashboard log table with a direct link to `/photos/:structureId` for each log
- Logs without a structure ID (e.g. synced from the phone without one set) link to `/photos/__noid_{id}` — the same key the photos-working page already uses
- Resolves discoverability issue: after a phone sync, users can now click **Photos** on the new log row and immediately see their synced photo thumbnails in the working page
- Increased table colSpan from 6 → 7 for loading/empty states

## Drag-and-drop reordering in Photos Working single-log view

- Added `GripVertical` drag handle column to the single-log entry table in `photos-working.tsx`
- Created `SortableEntryRow` component using `useSortable` from `@dnd-kit/sortable` — mirrors the pattern in `photo-log-editor.tsx`
- `LogEntries` component now owns its full `<Table>` (with `<TableHeader>`) and wraps it in `<DndContext>` so the accessibility announcer `<div>` never lands inside `<tbody>`
- `SortableContext` is placed inside `<TableBody>` for correct dnd-kit wiring; `DndContext` sits outside the `<table>` element
- On drag end: optimistic reorder via `queryClient.setQueryData`, then `useReorderPhotoEntries` persists new `sortOrder` to the server with `queryClient.invalidateQueries` on success
- `FlatEntriesTable` renders `<LogEntries>` directly (not wrapped in Table/TableBody) when `activeLogs.length === 1`; multi-log view keeps the existing flat sorted table unchanged

## Drag-and-drop reordering for staged photo thumbnails

- Added `SortableThumbnail` component using `useSortable` from `@dnd-kit/sortable` — wraps each thumbnail card in the DropZone strip
- Added `onReorder` prop to `DropZone`; on drag end, calls `onReorder(newVisibleIds)` with the reordered visible photo IDs
- `handleReorderStaged` in the parent splices the reordered visible photos back into their original positions within the full `staged` array, preserving relative order of hidden/assigned photos
- Drag activation requires 6px pointer movement so clicks (to assign a photo to a row) still work normally; uses `rectSortingStrategy` for the wrapping flex grid layout
- `DndContext` sits above the flex container (not inside it), avoiding any invalid DOM nesting

## Fix: "Tap to sync" banner now tappable on iOS

- The entire SyncBanner was wrapped in an inert `<View>`, so only the tiny refresh icon on the right was tappable — the banner text area was not interactive
- When there are pending changes and the device is online, the whole banner now renders as a `TouchableOpacity` that navigates to the sync screen
- Offline and "syncing…" states remain as non-interactive `<View>` (no action to take)
- Removed the separate icon-only `TouchableOpacity`; the refresh icon is now just an indicator inside the full-width tap target

## Drag-and-drop reordering in combined multi-log (flat) table

- Added `SortableFlatRowWrapper` component using `useSortable` — a thin wrapper that contributes the DnD ref and a `GripVertical` drag handle as the first cell; all existing row cells are passed as children
- Added `localOrder` state in `FlatEntriesTable` that overrides the computed DSO/category sort with a manually dragged order
- Added `displayEntries` derived value: when `localOrder` is set, entries are returned in that order; otherwise falls back to the computed `allEntries` sort
- `pagedEntries` and `totalPages` now read from `displayEntries` so pagination reflects the manual order
- Clicking a sort column header (DSO or Category) clears `localOrder` and restores computed sort
- On drag end: `localOrder` is updated optimistically; for each log whose entries changed relative order, `useReorderPhotoEntries` persists new `sortOrder` values — cross-log reordering is reflected locally in the session
- `DndContext` sits outside `<Table>` (correct nesting); `SortableContext` wraps the `pagedEntries.map` inside `<TableBody>`; colSpan values updated from 8/9 → 9/10 to account for the new handle column

## PDF export: added DSO and Photo Name columns

- Both the Inventory and Defect sections now include a **DSO** column (first) and a **Photo Name** column (second), matching the Excel export layout
- Rows are ordered by `sortOrder` — the same sequence shown in the app — so DSO values appear in app display order
- Column widths adjusted to accommodate the two new columns without overflowing letter-size portrait pages

## Photos Working page: Photo Log export (Excel + PDF)

- Added "Photo Log ▾" dropdown button to the All Entries toolbar on the per-structure Photos Working page, next to the existing "Export Excel" raw-data button
- **Photo Log Excel**: exports an `.xlsx` with Info, Inventory, and Defects sheets — same format as the Photo Log Editor export. For combined structures (multiple logs), each sheet prepends a "Log Title" column so rows are traceable per log
- **Photo Log PDF**: exports a `.pdf` matching the Photo Log Editor format. For combined structures, the header reads "Combined · N logs" and lists all included log titles. Both sections (Inventory, Defects) include DSO and Photo Name columns
- Both export options filter to entries with a DSO value set (entries without DSO are excluded)
- Rows are sorted by DSO ascending, then sortOrder ascending
- Menu items show "(no DSO entries)" and are disabled when the structure has no DSO-bearing entries
- Added `exportStructurePhotoLogToXlsx` to `photo-log-excel.ts` and `exportStructurePhotoLogToPDF` / `StructurePdfExportOptions` to `pdf-export.ts`

## Photos Working: Auto DSO button

- Added "Auto DSO" button to the All Entries toolbar (appears when there are entries)
- Clicking it auto-numbers inventory entries 1, 2, 3… and defect entries 1, 2, 3… independently, in current sort order — each series starts at 1
- All mutations fire in parallel (Promise.all) then affected log caches are invalidated in one pass
- Button shows a spinner and is disabled while running
- After auto-numbering, individual DSO cells remain click-to-edit — users can change any value or clear it to blank (blank = excluded from Photo Log export)

## [Unreleased]

### Added
- Added “Forgot password?” to web and field-app sign-in screens.
- Added email-based account recovery with random 30-minute temporary passwords and a required password change after sign-in.
- Added rate limiting and account-enumeration protection to recovery requests.

### Pending setup
- Resend is connected, but company-address delivery requires a verified sending domain and `PASSWORD_RECOVERY_FROM` configured to an address on that domain.

### Fixed
- Settings template table now respects "Hide columns" toggles — hiding a column removes both the header and every row cell for that column immediately
- Applies to all hideable columns on both Defect tab (FUA, Location, Repair Cat, Comment Status, Report Flag) and Inventory tab (Looking, Location, Repair Cat, Comment Status, Report Flag)
- colSpan on category group headers and empty-state rows now computed dynamically to match the visible column count

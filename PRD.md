# Product Requirements Document
# Bridge Photo Log

**Version:** 1.0
**Last Updated:** 2026-09-19
**Status:** Active Development

---

## 1. Overview

### 1.1 Purpose
Bridge Photo Log is a field-first web application for bridge inspection teams. It streamlines the process of capturing, organizing, labeling, and exporting the required photo documentation for bridge inspection reports across multiple state DOT standards (NCDOT, TxDOT, SCDOT, and others).

### 1.2 Problem Statement
Bridge inspectors currently manage photo logs using spreadsheets, paper forms, or disconnected tools. This creates several pain points:
- Photos must be manually matched to log entries and renamed individually
- DSO (Default Sort Order) sequencing is error-prone and tedious to maintain
- Different state DOTs require different photo sequences, with no shared tooling
- Field work is often done in areas with poor connectivity
- Producing a final formatted report requires significant post-processing

### 1.3 Target Users
- Bridge inspection teams (2–4 people per team) working in the field
- Team leads who produce final inspection reports
- Multi-state inspection firms that operate under NC, TX, SC, and other DOT standards

---

## 2. Goals & Success Metrics

| Goal | Metric |
|---|---|
| Reduce time to build a complete photo log | Log creation time < 30 min for a standard bridge |
| Eliminate manual photo renaming | 100% of photos renamed via app with zero manual file operations |
| Support multiple DOT standards | Templates available for NC, TX, TX-NSTM, SC; others addable |
| Usable in the field without connectivity | Core features (editing, photo assignment) work offline |
| Accurate DSO sequencing | DSO column sorts correctly in all views |

---

## 3. Features

### 3.0 Authentication and Password Recovery

**Requirements:**
- Users can request password recovery from both web and field-app sign-in screens.
- Recovery responses do not reveal whether an email address belongs to an account.
- Active accounts receive a random temporary password that expires after 30 minutes.
- A temporary password must be replaced immediately after sign-in.
- Recovery email delivery uses Resend. Delivery to company addresses remains inactive until a company sending domain is verified and `PASSWORD_RECOVERY_FROM` is configured with an address on that domain.

### 3.1 Photo Log Management (Dashboard)

**Description:** A central list of all photo logs with the ability to create and delete logs.

**Requirements:**
- Display all logs with Title, Structure ID, Date, and Team columns
- Create a new log via a dialog with fields: Template, State, Structure ID, Team Member Name
- Template dropdown reads dynamically from the Settings template library — any template created or copied in Settings appears here immediately
- Selecting a template auto-fills the State field from the template name prefix (editable)
- Log title is auto-generated as `{STATE} - {STRUCTURE_ID} Inspection`
- New logs created from a template are pre-populated with that template's inventory entries and DSO values
- Logs can be permanently deleted with a confirmation prompt

### 3.2 Photo Log Editor (`/logs/:id`)

**Description:** The primary data entry grid where inspectors map photos to descriptions.

**Requirements:**
- Tabbed views: Inventory entries and Defect entries
- Columns: Row #, Photo #, DSO (read-only), Category, Location, Looking, Description, FPD flag
- DSO is a read-only field seeded from the template; it represents the standardized photo sequence number
- Entries grouped by Category with collapsible sections
- Inline editing for all editable fields
- Drag-and-drop row reordering within a category group
- Add individual rows or add a full category group
- Support bulk-select and bulk-delete of entries
- Photo counter utility: double-clicking a Photo # cell stamps the current counter value and auto-increments
- Photo counter has a configurable **prefix** and **pad width** (e.g. prefix `""` + pad `3` → `"001"`, `"002"`); both are stored per-log on the server (`photoPrefix`, `photoPad`) so they survive across devices
- Entry type (Inventory / Defect) can be changed per row

### 3.3 Photos Working (`/photos/:structureId`)

**Description:** The high-throughput photo processing workspace used during and after field inspection.

**Requirements:**
- A 4-panel **Photo Requirements** bar at the top of the page: (1) Photo Drop Zone, (2) Required Aspect Ratio + Crop, (3) Max Size (MB) + Resize, (4) Date & Time Stamp Required + Apply Stamp
- Requirements are seeded from the structure's template preset (per-state) and remembered across sessions via last-used localStorage (`photo-log:requirements:last`); changes persist immediately
- Corrections run in a fixed order — **CROP → RESIZE → STAMP**. Resize is locked until the aspect-ratio requirement is satisfied; stamp is locked until resize is satisfied. A **Fix all** action runs the full pipeline in order.
- Aspect-ratio compliance: one-click auto center-crop to the required ratio for all non-compliant photos, plus manual per-photo crop (CropModal defaults to the required ratio)
- Orientation mismatch (e.g. portrait photo where a landscape ratio is required) raises a warning with a **Rotate** action
- Bulk photo upload via drag-and-drop dropzone
- Uploaded photos are analyzed for sharpness and exposure quality scores
- Photo pixel dimensions (`width`/`height`) are captured on add and lazy-loaded on restore for aspect/orientation checks
- EXIF date/time extracted from photos; falls back to filename parsing
- Photos can be cropped (individual or bulk), rotated, and date-stamped with an orange camera-style overlay
- Auto-assignment: app scans filenames for numeric patterns and matches to Photo # fields automatically
- Manual assignment: inspector can click to assign a photo to a specific log entry
- Assigned photos hidden from the dropzone to reduce clutter
- **Photo / # column** displays the formatted physical filename (`{prefix}{zero-padded number}`, e.g. `CER0133`) so inspectors can immediately identify which file to drag to each row. When a prefix is configured on the log, the raw sequential number appears as a small sub-label below the formatted name. Clicking opens the inline editor for the raw number.
- Thumbnail pre-match labels in the drop zone use the same `{prefix}{padded}` format (e.g. `→ CER0133`) when auto-select runs
- Sortable table with DSO as the primary sort column (ascending = standard report order)
- DSO sort uses the `dso` field value, with null/zero entries falling to the bottom
- Filter by category
- Bulk-select entries for deletion

### 3.4 File Rename Utility (`/logs/:id/rename`)

**Description:** Uses the browser's File System Access API to rename photos on the user's local machine to match the log.

**Requirements:**
- Inspector selects a local folder containing raw photos
- App generates new filenames in the format `{DSO}_{Category}_{Description}_{Looking}.jpg`
- Preview rename operations before committing
- Renamed files written back to disk without leaving the browser

### 3.5 Template Management (Settings)

**Description:** A full CRUD editor for the photo sequence templates used to pre-populate new logs.

**Requirements:**
- List all templates; select one to edit
- Each template contains rows with: Category, Description, Location, Looking Direction, DSO (sortOrder), Entry Type
- Rows organized into collapsible category groups
- Drag-and-drop reordering of rows within a group, and of groups within the template
- Add / delete individual rows or entire category groups
- Create a new blank template or copy an existing one as a starting point
- Rename any template
- Delete templates (built-in defaults cannot be deleted)
- Changes saved explicitly on "Save Changes" — not auto-saved
- Built-in templates: NC — NCDOT Standard, TX — Routine, TX-NSTM — Fracture Critical

### 3.6 PDF Import

**Description:** Bootstrap a log from an existing NCDOT or TxDOT photo log PDF.

**Requirements:**
- Accept uploaded PDF files
- Parse both flat-text PDFs and fillable AcroForm PDFs
- Detect columns: Photo #, Location, Looking Direction, Description, FPD flag
- Present a diff/merge view showing what will be imported vs. what already exists
- Inspector can choose to merge into the current log or replace it
- Handles malformed or partially filled PDFs gracefully with clear error messages

### 3.7 Offline Support

**Description:** Core functionality must work without an internet connection for field use.

**Requirements:**
- TanStack Query cache persisted to localStorage (web)
- Expo field app stores all logs, entries, and photos in on-device SQLite
- Log and entry data readable and editable offline
- Mutations queued and replayed when the user manually syncs
- Photo uploads queued offline with status indicators
- The field app caches each template's full entry set (synced from the server) on-device; new logs are pre-populated with both Inventory and Defect entries from the contract-state template — categories, DSO, and descriptions — grouped exactly like the web. Seeding happens at log creation, so a device must sync at least once to cache the template before creating a log; existing logs are not retroactively re-seeded.

### 3.8 Manual Sync (Expo field app)

**Description:** The field app never uploads automatically — the inspector controls exactly when and how much data leaves the device.

**Requirements:**
- Nothing syncs on reconnect, on app launch, or on a timer; sync only runs when the user taps "Sync Now"
- Before uploading queued photos, show a confirmation dialog with the total pending photo size and a Wi-Fi suggestion
- The dialog offers two paths: upload at full quality, or reduce each photo to its agency-required size first
- The per-photo size target is configured per template (Max photo size, in KB) in the web Settings template editor; blank means full quality
- Reduction compresses each photo toward the target via JPEG quality/dimension stepping (never upscaling) at sync time
- Loaded photos are reviewable from each log row: tap a row's thumbnail to open a full-screen preview, with an option to replace the photo

---

## 4. Data Model

### Photo Log
| Field | Type | Notes |
|---|---|---|
| id | integer | Auto-increment primary key |
| title | text | Auto-generated or user-edited |
| structureId | text | Bridge structure number |
| state | text | State abbreviation (NC, TX, SC…) |
| team | text | Inspector name(s) |
| date | date | Inspection date |

### Photo Entry
| Field | Type | Notes |
|---|---|---|
| id | integer | Auto-increment primary key |
| logId | integer | FK → photo_logs.id |
| sortOrder | integer | Current display position (mutable) |
| dso | integer | Default Sort Order from template (stable reference) |
| category | text | Photo category group |
| description | text | Photo description |
| location | text | Physical location on structure |
| looking | text | Camera direction |
| photoNumber | text | Assigned photo number |
| entryType | text | "inventory" or "defect" |
| fpd | boolean | First Photo Defect flag |
| photoPath | text | Object storage path for assigned photo |

---

## 5. Templates

Templates are stored in browser localStorage under the `photo-log-templates-v2` key namespace. Built-in templates are defined in code and serve as defaults if no localStorage entry exists. User-created templates are stored only in localStorage with generated IDs (`tpl-{timestamp}`).

### Built-in Templates
| ID | Name | Entries |
|---|---|---|
| NC | NC — NCDOT Standard | ~66 rows across 8 categories |
| TX | TX — Routine | 9 rows across inventory categories |
| TX - NSTM | TX-NSTM — Fracture Critical | 20 rows with paired upstream/downstream grouping |

---

## 6. Non-Functional Requirements

| Requirement | Target |
|---|---|
| Page load time | < 2 seconds on a 4G connection |
| Offline capability | Full read/edit with queue-and-replay for writes |
| Photo processing | Resize target < 2 MB per photo |
| Browser support | Chrome / Edge (File System Access API required for rename feature) |
| Deployment | Hosted on Replit, served over HTTPS |

---

## 7. Out of Scope (v1)

- Multi-user / team collaboration (real-time sync)
- Mobile native app
- Direct integration with state DOT reporting portals
- OH (Ohio) template — no standard defined yet
- AI-powered photo description generation
- Video capture or 360° photo support

---

## 8. Open Questions

| # | Question | Owner | Status |
|---|---|---|---|
| 1 | Should DSO be editable in the log editor, or always locked to the template value? | Product | Open |
| 2 | What is the correct photo naming convention for SC/SCDOT exports? | Inspector SME | Open |
| 3 | Should templates sync to the server (per user account) rather than staying in localStorage? | Engineering | Open |
| 4 | Is an OH (Ohio DOT) template needed, and if so what is the standard photo sequence? | Inspector SME | Open |
| 5 | What is the target PDF output format for each state? | Product | Open |

---

## 9. Revision History

| Version | Date | Author | Notes |
|---|---|---|---|
| 1.0 | 2026-05-25 | Agent | Initial PRD created from existing feature set |

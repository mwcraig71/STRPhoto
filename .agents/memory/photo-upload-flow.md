---
name: Photo upload flow (Expo)
description: Correct two-step upload pattern for Expo field app photos to object storage
---

# Photo Upload Flow

## Rule
Photo uploads are a two-step presigned-URL flow — never a direct `POST /api/storage/upload` (that route does not exist).

## How to apply
1. `POST /api/storage/uploads/request-url` with `{ name: string, size: number, contentType: string }` → `{ uploadURL, objectPath }`
2. `FileSystem.uploadAsync(uploadURL, localUri, { httpMethod: "PUT", uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT, headers: { "Content-Type": "image/jpeg" } })`
   - Import the classic functions (`getInfoAsync`, `uploadAsync`, `FileSystemUploadType`, `readAsStringAsync`) from **`expo-file-system/legacy`** — see the SDK 54 note below.
   - Do **not** use `new File([localUri], ...)` — this embeds the path string as file content, not the actual bytes.

**Why:** The storage API uses presigned URLs (object storage pattern). `new File([uri], ...)` (array syntax) is the web File API — it treats its first argument as content parts, not a source path.

## SDK 54 gotcha: classic FS functions moved to `expo-file-system/legacy`
In Expo SDK 54 (`expo-file-system` 19.x) the classic functions were **removed from
the package's main entry point** and now **throw** a deprecation/migration error
when called from `import * as FileSystem from "expo-file-system"`. The thrown
message ("Method `readAsStringAsync` imported from 'expo-file-system' is
deprecated…") gets surfaced to users (e.g. as "Transcription failed — …").

**Fix:** import classic APIs from `expo-file-system/legacy`. Applies to both static
imports and `await import("expo-file-system/legacy")`. The new `File`/`Directory`
class API lives on the main entry; the function API lives on `/legacy`.

**How to apply:** any call to `readAsStringAsync`, `getInfoAsync`, `uploadAsync`,
`downloadAsync`, `writeAsStringAsync`, `deleteAsync`, etc. must come from
`expo-file-system/legacy`, or migrate to the `File`/`Directory` classes.

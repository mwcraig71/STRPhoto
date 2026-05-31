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
   - Use `expo-file-system` (v1, not `expo-file-system/next`) for `getInfoAsync` (file size) and `uploadAsync`.
   - Do **not** use `new File([localUri], ...)` — this embeds the path string as file content, not the actual bytes.

**Why:** The storage API uses presigned URLs (object storage pattern). `expo-file-system/next` `File([uri], ...)` (array syntax) is the web File API — it treats its first argument as content parts, not a source path.

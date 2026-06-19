import { ReplitConnectors } from "@replit/connectors-sdk";

const ONEDRIVE_ROOT = "Bridge Monkey";

/**
 * Upload a file to OneDrive under Bridge Monkey/{folderName}/{filename}.
 * Uses simple upload for files ≤ 4 MB, upload sessions for larger files.
 */
export async function uploadToOneDrive(
  connectors: ReplitConnectors,
  folderName: string,
  filename: string,
  buffer: Buffer,
  contentType: string
): Promise<void> {
  const fullPath = `${ONEDRIVE_ROOT}/${folderName}/${filename}`.replace(/\/{2,}/g, "/");
  const encodedPath = fullPath.split("/").map(encodeURIComponent).join("/");

  if (buffer.length <= 4 * 1024 * 1024) {
    const res = await connectors.proxy("onedrive", `/v1.0/me/drive/root:/${encodedPath}:/content`, {
      method: "PUT",
      headers: { "Content-Type": contentType },
      body: buffer,
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`OneDrive upload failed (${res.status}): ${text.slice(0, 300)}`);
    }
  } else {
    // Upload session — required for files > 4 MB
    // Chunk size must be a multiple of 320 KiB per Microsoft docs
    const CHUNK_SIZE = 320 * 1024 * 10; // 3.2 MB

    const sessionRes = await connectors.proxy("onedrive", `/v1.0/me/drive/root:/${encodedPath}:/createUploadSession`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item: { "@microsoft.graph.conflictBehavior": "replace" } }),
    });
    if (!sessionRes.ok) {
      const text = await sessionRes.text();
      throw new Error(`Failed to create upload session (${sessionRes.status}): ${text.slice(0, 300)}`);
    }
    const { uploadUrl } = await sessionRes.json() as { uploadUrl: string };

    for (let offset = 0; offset < buffer.length; offset += CHUNK_SIZE) {
      const end = Math.min(offset + CHUNK_SIZE, buffer.length);
      const chunk = buffer.subarray(offset, end);
      const uploadRes = await fetch(uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Range": `bytes ${offset}-${end - 1}/${buffer.length}`,
          "Content-Length": String(chunk.length),
          "Content-Type": contentType,
        },
        body: chunk,
      });
      // 202 = accepted (more chunks coming), 201/200 = complete
      if (!uploadRes.ok && uploadRes.status !== 202) {
        const text = await uploadRes.text();
        throw new Error(`Chunk upload failed (${uploadRes.status}): ${text.slice(0, 300)}`);
      }
    }
  }
}

/**
 * Get the OneDrive web URL for the export folder (so we can link to it).
 */
export async function getOneDriveFolderUrl(
  connectors: ReplitConnectors,
  folderName: string
): Promise<string | null> {
  try {
    const fullPath = `${ONEDRIVE_ROOT}/${folderName}`.replace(/\/{2,}/g, "/");
    const encodedPath = fullPath.split("/").map(encodeURIComponent).join("/");
    const res = await connectors.proxy("onedrive", `/v1.0/me/drive/root:/${encodedPath}`);
    if (!res.ok) return null;
    const data = await res.json() as { webUrl?: string };
    return data.webUrl ?? null;
  } catch {
    return null;
  }
}

import { ReplitConnectors } from "@replit/connectors-sdk";

export const DEFAULT_ONEDRIVE_ROOT = "Bridge Monkey";
const GRAPH_BASE = "https://graph.microsoft.com/v1.0";

/**
 * Auth can be either:
 *   - A ReplitConnectors instance  → requests proxied through the Replit
 *     connector (useful as a server-side fallback / developer account).
 *   - A string                     → Microsoft OAuth access token obtained
 *     from the user's own sign-in; used directly as a Bearer token on the
 *     Graph API.
 */
type Auth = ReplitConnectors | string;

async function graphFetch(
  auth: Auth,
  graphPath: string,
  options?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string | Buffer | Uint8Array;
  }
): Promise<Response> {
  if (typeof auth === "string") {
    return fetch(`${GRAPH_BASE}${graphPath}`, {
      method: options?.method ?? "GET",
      headers: {
        Authorization: `Bearer ${auth}`,
        ...options?.headers,
      },
      body: options?.body,
    });
  } else {
    return auth.proxy("onedrive", `/v1.0${graphPath}`, options as Parameters<typeof auth.proxy>[2]);
  }
}

/**
 * Upload a file to OneDrive under Bridge Monkey/{folderName}/{filename}.
 * Uses simple upload for files ≤ 4 MB, upload sessions for larger files.
 */
export async function uploadToOneDrive(
  auth: Auth,
  rootFolder: string,
  folderName: string,
  filename: string,
  buffer: Buffer,
  contentType: string
): Promise<void> {
  const fullPath = `${rootFolder}/${folderName}/${filename}`.replace(/\/{2,}/g, "/");
  const encodedPath = fullPath.split("/").map(encodeURIComponent).join("/");

  if (buffer.length <= 4 * 1024 * 1024) {
    const res = await graphFetch(auth, `/me/drive/root:/${encodedPath}:/content`, {
      method: "PUT",
      headers: { "Content-Type": contentType },
      body: buffer,
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`OneDrive upload failed (${res.status}): ${text.slice(0, 300)}`);
    }
  } else {
    const CHUNK_SIZE = 320 * 1024 * 10; // 3.2 MB — must be multiple of 320 KiB

    const sessionRes = await graphFetch(auth, `/me/drive/root:/${encodedPath}:/createUploadSession`, {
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
  auth: Auth,
  rootFolder: string,
  folderName: string
): Promise<string | null> {
  try {
    const fullPath = `${rootFolder}/${folderName}`.replace(/\/{2,}/g, "/");
    const encodedPath = fullPath.split("/").map(encodeURIComponent).join("/");
    const res = await graphFetch(auth, `/me/drive/root:/${encodedPath}`);
    if (!res.ok) return null;
    const data = await res.json() as { webUrl?: string };
    return data.webUrl ?? null;
  } catch {
    return null;
  }
}

import { useState, useRef, useCallback, useEffect, useMemo } from "react";
import type { AccountInfo } from "@azure/msal-browser";
import { MS_AUTH_ENABLED, initMsAuth, msSignIn, msSignOut, msGetToken } from "@/lib/msAuth";
import { getTemplateList, getTemplateEntries } from "@/lib/template-store";
import { useTemplates } from "@/lib/use-templates";
import { Link, useRoute } from "wouter";
import {
  useListPhotoLogs,
  useListPhotoEntries,
  useUpdatePhotoEntry,
  useDeletePhotoEntry,
  useCreatePhotoEntry,
  useUpdatePhotoLog,
  useDeletePhotoLog,
  useReorderPhotoEntries,
  getListPhotoEntriesQueryKey,
  getListPhotoLogsQueryKey,
  getWordTemplate,
} from "@workspace/api-client-react";
import { exportPhotoLogWord, type WordExportData } from "@/lib/word-export";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Upload, ImageIcon, ExternalLink, Loader2,
  X, Check, Eye, EyeOff, Crop, Clock, Download, Trash2, ArrowLeft, Minimize2, Pencil, FileText, AlertCircle,
  Wand2, AlertTriangle, ChevronDown, FileSpreadsheet, Archive, CloudUpload, GripVertical, Hash,
} from "lucide-react";
import AppNav from "@/components/app-nav";
import { format } from "date-fns";
import { generatePhotoReport } from "@/lib/report-generator";
import { exportStructurePhotoLogToXlsx } from "@/lib/photo-log-excel";
import { exportStructurePhotoLogToPDF } from "@/lib/pdf-export";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import * as XLSX from "xlsx";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  verticalListSortingStrategy,
  rectSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────
interface PhotoQuality {
  sharpness: number;
  exposure: number;
  score: number;
}

interface StagedPhoto {
  id: string;
  file: File | null;       // null when restored from session
  fileName: string;
  lastModified: number;    // ms epoch — file mod time (last resort)
  dateTaken: number | null;// ms epoch — EXIF DateTimeOriginal or filename parse
  dateTakenSource: "exif" | "filename" | null; // how dateTaken was determined
  previewUrl: string;
  objectPath: string | null;
  uploading: boolean;
  error: boolean;
  assigned: boolean;
  hidden: boolean;
  quality: PhotoQuality | null;
  analyzingQuality: boolean;
  preMatchLabel: string | null;
  stamped: boolean;
  fileSize: number | null; // bytes
  width: number | null;    // natural pixel width (for aspect-ratio checks)
  height: number | null;   // natural pixel height
}

interface PersistedEntry {
  id: string;
  fileName: string;
  lastModified: number;
  dateTaken: number | null;
  dateTakenSource: "exif" | "filename" | null;
  objectPath: string;
  quality: PhotoQuality | null;
  assigned: boolean;
  hidden: boolean;
  stamped: boolean;
  fileSize: number | null;
  width: number | null;
  height: number | null;
}

// Photo correction requirements for a structure's photos.
interface PhotoRequirements {
  aspectRatio: string | null; // e.g. "3:2"; null = no requirement
  maxSizeMB: number | null;   // null = no limit
  stampRequired: boolean;
}

// Result of a single correction step (crop/resize) — used to compute the next
// phase of "Fix all" deterministically without waiting on a React re-render.
interface PhotoCorrection {
  id: string;
  objectPath: string;
  previewUrl: string;
  fileSize: number | null;
  width: number | null;
  height: number | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────────────────────
const RATIOS = [
  { label: "4:3",  w: 4,  h: 3 },
  { label: "3:2",  w: 3,  h: 2 },
  { label: "16:9", w: 16, h: 9 },
  { label: "1:1",  w: 1,  h: 1 },
  { label: "2:3",  w: 2,  h: 3 },
  { label: "3:4",  w: 3,  h: 4 },
] as const;

const SESSION_PREFIX = "photo-log:dropzone:";
function sessionKey(structureId: string) { return SESSION_PREFIX + structureId; }

// ─────────────────────────────────────────────────────────────────────────────
// Canvas / image utilities
// ─────────────────────────────────────────────────────────────────────────────
function loadImageElement(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

async function analyzeQuality(previewUrl: string): Promise<PhotoQuality> {
  const img = await loadImageElement(previewUrl);
  const MAX = 300;
  const scale = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.round(img.naturalWidth * scale);
  const h = Math.round(img.naturalHeight * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);

  const gray = new Float32Array(w * h);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  }
  let lapSum = 0, lapSumSq = 0, n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const lap = 4 * gray[y * w + x] - gray[(y-1)*w+x] - gray[(y+1)*w+x] - gray[y*w+(x-1)] - gray[y*w+(x+1)];
      lapSum += lap; lapSumSq += lap * lap; n++;
    }
  }
  const lapMean = lapSum / n;
  const sharpness = Math.min(100, Math.sqrt(lapSumSq / n - lapMean * lapMean) * 1.5);

  let totalBright = 0, overCount = 0, underCount = 0;
  for (let i = 0; i < gray.length; i++) {
    totalBright += gray[i];
    if (gray[i] > 235) overCount++;
    if (gray[i] < 20) underCount++;
  }
  const meanBright = totalBright / gray.length;
  const brightScore = Math.max(0, 100 - Math.abs(meanBright - 128) * 0.6);
  const exposure = Math.max(0, brightScore - ((overCount + underCount) / gray.length) * 250);
  return { sharpness, exposure, score: sharpness * 0.65 + exposure * 0.35 };
}

// ─────────────────────────────────────────────────────────────────────────────
// EXIF date reader — extracts DateTimeOriginal from JPEG binary data
// ─────────────────────────────────────────────────────────────────────────────
function readExifAscii(view: DataView, offset: number, length: number): string {
  let str = "";
  for (let i = 0; i < length && offset + i < view.byteLength; i++) {
    const c = view.getUint8(offset + i);
    if (c === 0) break;
    str += String.fromCharCode(c);
  }
  return str;
}

function parseExifDateStr(str: string): Date | null {
  // EXIF format: "YYYY:MM:DD HH:MM:SS"
  const m = str.match(/^(\d{4}):(\d{2}):(\d{2})\s+(\d{2}):(\d{2}):(\d{2})/);
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  return isNaN(d.getTime()) ? null : d;
}

async function readExifDateTaken(file: File): Promise<Date | null> {
  try {
    // First 128 KB covers EXIF for virtually all cameras
    const buf = await file.slice(0, 131072).arrayBuffer();
    const view = new DataView(buf);

    // Must start with JPEG SOI marker FFD8
    if (view.getUint16(0) !== 0xFFD8) return null;

    // Walk JPEG segments to find APP1 (FFE1)
    let pos = 2;
    while (pos < buf.byteLength - 4) {
      const marker = view.getUint16(pos);
      const segLen  = view.getUint16(pos + 2); // includes the 2 length bytes

      if (marker === 0xFFE1) {
        // Check for "Exif\0\0" signature at pos+4
        if (view.getUint32(pos + 4) === 0x45786966 &&   // "Exif"
            view.getUint16(pos + 8) === 0x0000) {        // \0\0
          const tiff = pos + 10; // TIFF header starts here

          // Byte order: 0x4949 = little-endian (II), 0x4D4D = big-endian (MM)
          const le = view.getUint16(tiff) === 0x4949;
          const r16 = (o: number) => view.getUint16(tiff + o, le);
          const r32 = (o: number) => view.getUint32(tiff + o, le);

          if (r16(2) !== 42) return null; // TIFF magic number

          // IFD0
          const ifd0 = r32(4);
          const ifd0count = r16(ifd0);
          let exifIfdPtr: number | null = null;
          let dateTimeStr: string | null = null;

          for (let i = 0; i < ifd0count; i++) {
            const e = ifd0 + 2 + i * 12;
            const tag = r16(e);
            if (tag === 0x8769) {                       // ExifIFD pointer
              exifIfdPtr = r32(e + 8);
            } else if (tag === 0x0132) {                // DateTime (fallback)
              const cnt = r32(e + 4);
              dateTimeStr = readExifAscii(view, tiff + r32(e + 8), cnt);
            }
          }

          // Prefer DateTimeOriginal from ExifIFD (0x9003)
          if (exifIfdPtr !== null) {
            const subCount = r16(exifIfdPtr);
            for (let i = 0; i < subCount; i++) {
              const e = exifIfdPtr + 2 + i * 12;
              const tag = r16(e);
              if (tag === 0x9003) {                     // DateTimeOriginal
                const cnt = r32(e + 4);
                const s = readExifAscii(view, tiff + r32(e + 8), cnt);
                if (s) { dateTimeStr = s; break; }
              }
            }
          }

          if (dateTimeStr) return parseExifDateStr(dateTimeStr);
        }
        break; // Only the first APP1 carries EXIF
      }

      // SOS marker — image data starts, stop scanning
      if (marker === 0xFFDA) break;
      pos += 2 + segLen;
    }
  } catch {
    // Malformed file or not a JPEG — fall through
  }
  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Filename date parser — fallback when EXIF is absent
// Supported patterns (most-specific first):
//   • 13-digit ms-epoch suffix   _1779288529779
//   • YYYYMMDD_HHMMSS            IMG_20260507_084600
//   • YYYY-MM-DD_HH-MM-SS        2026-05-07_08-46-00
//   • YYYY-MM-DD                 photo-2026-05-07
// ─────────────────────────────────────────────────────────────────────────────
function parseFilenameDate(fileName: string): Date | null {
  const name = fileName.replace(/\.[^.]+$/, ""); // strip extension

  // 13-digit Unix ms timestamp — e.g. ABA00004_1779288529779
  const msMatch = name.match(/_(\d{13})(?:[_.]|$)/);
  if (msMatch) {
    const d = new Date(parseInt(msMatch[1], 10));
    if (!isNaN(d.getTime()) && d.getFullYear() >= 2000) return d;
  }

  // YYYYMMDD_HHMMSS or YYYYMMDDHHMMSS — e.g. IMG_20260507_084600
  const compact = name.match(/(?:^|[_\-])(\d{4})(\d{2})(\d{2})[_\-]?(\d{2})(\d{2})(\d{2})(?:[_\-]|$)/);
  if (compact) {
    const d = new Date(+compact[1], +compact[2] - 1, +compact[3], +compact[4], +compact[5], +compact[6]);
    if (!isNaN(d.getTime()) && d.getFullYear() >= 2000) return d;
  }

  // YYYY-MM-DD_HH-MM-SS — e.g. 2026-05-07_08-46-00
  const dashed = name.match(/(\d{4})-(\d{2})-(\d{2})[_T](\d{2})-(\d{2})-(\d{2})/);
  if (dashed) {
    const d = new Date(+dashed[1], +dashed[2] - 1, +dashed[3], +dashed[4], +dashed[5], +dashed[6]);
    if (!isNaN(d.getTime()) && d.getFullYear() >= 2000) return d;
  }

  // YYYY-MM-DD only — e.g. photo-2026-05-07
  const dateOnly = name.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (dateOnly) {
    const d = new Date(+dateOnly[1], +dateOnly[2] - 1, +dateOnly[3]);
    if (!isNaN(d.getTime()) && d.getFullYear() >= 2000) return d;
  }

  return null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Photo number → filename matching helpers
// ─────────────────────────────────────────────────────────────────────────────
/** Returns the filename without its extension (e.g. "N-815.JPG" → "N-815"). */
function filenameStem(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, "");
}

/**
 * Extracts the leading alphabetic-only prefix from a filename stem,
 * ignoring punctuation like dashes (e.g. "N-010.JPG" → "N", "CER0188.JPG" → "CER").
 */
function extractFilePrefix(fileName: string): string {
  const base = filenameStem(fileName);
  const m = base.match(/^([A-Za-z]+)/);
  return m ? m[1].toUpperCase() : "";
}

/**
 * Returns true when the filename stem matches the entry's formatted Photo # (or any number
 * in its range, if photoEndNumber is set), using the log's prefix and pad settings.
 *
 * Examples (prefix="N-", pad=3):
 *   stem "N-015", photoNumber="15"                       → "N-015" === "N-015" ✓
 *   stem "N-015", photoNumber="13", photoEndNumber="18"  → "N-015" in N-013..N-018 ✓
 *   stem "N-815", photoNumber="815"                      → "N-815" === "N-815" ✓
 *
 * NOTE: formatPhotoName is a hoisted function declaration defined later in this file.
 */
function photoEntryMatchesStem(
  entryPhotoNum: string,
  photoEndNumber: string | null | undefined,
  stem: string,
  prefix: string,
  pad: number
): boolean {
  return findMatchingPhotoNumber(entryPhotoNum, photoEndNumber, stem, prefix, pad) !== null;
}

/**
 * Returns the specific photo number (as a string) within the entry's range that matches
 * the given filename stem, or null if no match. For single-number entries, returns
 * entryPhotoNum itself if it matches.
 */
function findMatchingPhotoNumber(
  entryPhotoNum: string,
  photoEndNumber: string | null | undefined,
  stem: string,
  prefix: string,
  pad: number
): string | null {
  if (!entryPhotoNum.trim() || !stem) return null;
  const stemLower = stem.toLowerCase();
  const start = parseInt(entryPhotoNum, 10);
  const end = photoEndNumber ? parseInt(photoEndNumber, 10) : NaN;
  if (!isNaN(start) && !isNaN(end) && end > start && end - start < 500) {
    for (let n = start; n <= end; n++) {
      const f = formatPhotoName(String(n), prefix, pad);
      if (f && f.toLowerCase() === stemLower) return String(n);
    }
    return null;
  }
  const f = formatPhotoName(entryPhotoNum, prefix, pad);
  if (f && f.toLowerCase() === stemLower) return entryPhotoNum;
  // Fallback: also accept a direct raw match (e.g. photoNumber already has prefix)
  return entryPhotoNum.trim().toLowerCase() === stemLower ? entryPhotoNum : null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Upload helper
// ─────────────────────────────────────────────────────────────────────────────
async function uploadFile(file: File): Promise<string> {
  const urlRes = await fetch("/api/storage/uploads/request-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: file.name, size: file.size, contentType: file.type }),
  });
  if (!urlRes.ok) throw new Error("Failed to get upload URL");
  const { uploadURL, objectPath } = await urlRes.json();
  const uploadRes = await fetch(uploadURL, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
  if (!uploadRes.ok) throw new Error("Upload failed");
  return objectPath as string;
}

// ─────────────────────────────────────────────────────────────────────────────
// Date stamp — orange camera-style text overlay
// ─────────────────────────────────────────────────────────────────────────────
async function applyDateStamp(photo: StagedPhoto): Promise<string> {
  const img = await loadImageElement(photo.previewUrl);
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0);

  // Prefer EXIF "Date taken", fall back to file modification time
  const stampMs = photo.dateTaken ?? photo.lastModified;
  const dateStr = format(new Date(stampMs), "yyyy/MM/dd  HH:mm");
  const fontSize = Math.max(14, Math.round(img.naturalWidth * 0.028));
  const margin = Math.round(img.naturalWidth * 0.022);

  ctx.textAlign = "right";
  ctx.textBaseline = "bottom";
  ctx.font = `bold ${fontSize}px 'Courier New', monospace`;

  // Thin black outline for readability on any background
  ctx.strokeStyle = "rgba(0,0,0,0.85)";
  ctx.lineWidth = Math.max(1, fontSize * 0.14);
  ctx.lineJoin = "round";
  ctx.strokeText(dateStr, img.naturalWidth - margin, img.naturalHeight - margin);

  // Orange fill matching camera imprint style
  ctx.fillStyle = "rgb(255, 96, 0)";
  ctx.fillText(dateStr, img.naturalWidth - margin, img.naturalHeight - margin);

  const blob = await new Promise<Blob>((res, rej) =>
    canvas.toBlob((b) => (b ? res(b) : rej(new Error("toBlob failed"))), "image/jpeg", 0.93)
  );
  const stamped = new File([blob], photo.fileName.replace(/\.[^.]+$/, "_stamped.jpg"), { type: "image/jpeg" });
  return uploadFile(stamped);
}

// ─────────────────────────────────────────────────────────────────────────────
// Crop a loaded image using relative fractions, upload and return objectPath
// ─────────────────────────────────────────────────────────────────────────────
async function cropAndUpload(
  img: HTMLImageElement,
  fracX: number, fracY: number, fracW: number, fracH: number,
  fileName: string
): Promise<{ objectPath: string; blobUrl: string }> {
  const sx = fracX * img.naturalWidth;
  const sy = fracY * img.naturalHeight;
  const sw = fracW * img.naturalWidth;
  const sh = fracH * img.naturalHeight;
  const out = document.createElement("canvas");
  out.width = Math.round(sw);
  out.height = Math.round(sh);
  const ctx = out.getContext("2d")!;
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, out.width, out.height);
  const blob = await new Promise<Blob>((res, rej) =>
    out.toBlob((b) => (b ? res(b) : rej(new Error("toBlob failed"))), "image/jpeg", 0.92)
  );
  const blobUrl = URL.createObjectURL(blob);
  const file = new File([blob], fileName.replace(/\.[^.]+$/, "_cropped.jpg"), { type: "image/jpeg" });
  const objectPath = await uploadFile(file);
  return { objectPath, blobUrl };
}

// ─────────────────────────────────────────────────────────────────────────────
// Download a single staged photo from storage
// ─────────────────────────────────────────────────────────────────────────────
async function downloadPhoto(objectPath: string, fileName: string) {
  const res = await fetch(`/api/storage${objectPath}`);
  if (!res.ok) throw new Error("Download failed");
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

// ─────────────────────────────────────────────────────────────────────────────
// Session persistence
// ─────────────────────────────────────────────────────────────────────────────
function saveSession(structureId: string, photos: StagedPhoto[]) {
  if (!structureId) return;
  const entries: PersistedEntry[] = photos
    .filter((p) => p.objectPath && !p.error)
    .map((p) => ({
      id: p.id,
      fileName: p.fileName,
      lastModified: p.lastModified,
      dateTaken: p.dateTaken,
      dateTakenSource: p.dateTakenSource,
      objectPath: p.objectPath!,
      quality: p.quality,
      assigned: p.assigned,
      hidden: p.hidden,
      stamped: p.stamped,
      fileSize: p.fileSize,
      width: p.width,
      height: p.height,
    }));
  try {
    localStorage.setItem(sessionKey(structureId), JSON.stringify(entries));
  } catch {}
}

function loadSession(structureId: string): StagedPhoto[] {
  try {
    const raw = localStorage.getItem(sessionKey(structureId));
    if (!raw) return [];
    const entries: PersistedEntry[] = JSON.parse(raw);
    return entries.map((e) => ({
      id: e.id,
      file: null,
      fileName: e.fileName,
      lastModified: e.lastModified,
      dateTaken: e.dateTaken ?? null,
      dateTakenSource: e.dateTakenSource ?? null,
      previewUrl: `/api/storage${e.objectPath}`,
      objectPath: e.objectPath,
      uploading: false,
      error: false,
      assigned: e.assigned,
      hidden: e.hidden,
      quality: e.quality,
      analyzingQuality: false,
      preMatchLabel: null,
      stamped: e.stamped,
      fileSize: e.fileSize ?? null,
      width: e.width ?? null,
      height: e.height ?? null,
    }));
  } catch {
    return [];
  }
}

function clearSession(structureId: string) {
  try { localStorage.removeItem(sessionKey(structureId)); } catch {}
}

// ─────────────────────────────────────────────────────────────────────────────
// Crop Modal — supports single-photo and crop-all modes
// ─────────────────────────────────────────────────────────────────────────────
interface CropUpdate { id: string; objectPath: string; previewUrl: string }

function CropModal({
  photo,
  allPhotos,
  onClose,
  onCropped,
  initialRatio,
}: {
  photo: StagedPhoto;
  allPhotos: StagedPhoto[];
  onClose: () => void;
  onCropped: (updates: CropUpdate[]) => void;
  initialRatio?: string | null;
}) {
  const [ratioIdx, setRatioIdx] = useState(() => {
    const idx = RATIOS.findIndex((r) => r.label === initialRatio);
    return idx >= 0 ? idx : 0;
  });
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [cropBox, setCropBox] = useState({ x: 0, y: 0, w: 0, h: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef<{ mx: number; my: number; cx: number; cy: number } | null>(null);
  const [applying, setApplying] = useState(false);
  const [applyToAll, setApplyToAll] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const ratio = RATIOS[ratioIdx];
  const eligibleOthers = allPhotos.filter((p) => p.id !== photo.id && !p.assigned && !p.hidden && !!p.objectPath);

  useEffect(() => {
    loadImageElement(photo.previewUrl).then((img) => {
      imgRef.current = img; setImgLoaded(true);
    });
  }, [photo.previewUrl]);

  const computeCropBox = useCallback(() => {
    const canvas = canvasRef.current; const img = imgRef.current;
    if (!canvas || !img) return;
    const r = ratio.w / ratio.h;
    let bw = canvas.width, bh = bw / r;
    if (bh > canvas.height) { bh = canvas.height; bw = bh * r; }
    setCropBox({ x: (canvas.width - bw) / 2, y: (canvas.height - bh) / 2, w: bw, h: bh });
  }, [ratio]);

  useEffect(() => {
    if (!imgLoaded) return;
    const canvas = canvasRef.current; const img = imgRef.current;
    if (!canvas || !img) return;
    const scale = Math.min(600 / img.naturalWidth, 420 / img.naturalHeight, 1);
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    computeCropBox();
  }, [imgLoaded, computeCropBox]);

  // Draw
  useEffect(() => {
    const canvas = canvasRef.current; const img = imgRef.current;
    if (!canvas || !img || !imgLoaded) return;
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.clearRect(cropBox.x, cropBox.y, cropBox.w, cropBox.h);
    ctx.drawImage(
      img,
      (cropBox.x / canvas.width) * img.naturalWidth, (cropBox.y / canvas.height) * img.naturalHeight,
      (cropBox.w / canvas.width) * img.naturalWidth, (cropBox.h / canvas.height) * img.naturalHeight,
      cropBox.x, cropBox.y, cropBox.w, cropBox.h
    );
    ctx.strokeStyle = "rgba(255,255,255,0.9)"; ctx.lineWidth = 2;
    ctx.strokeRect(cropBox.x, cropBox.y, cropBox.w, cropBox.h);
    ctx.strokeStyle = "rgba(255,255,255,0.3)"; ctx.lineWidth = 1;
    for (let i = 1; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(cropBox.x + (cropBox.w / 3) * i, cropBox.y);
      ctx.lineTo(cropBox.x + (cropBox.w / 3) * i, cropBox.y + cropBox.h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cropBox.x, cropBox.y + (cropBox.h / 3) * i);
      ctx.lineTo(cropBox.x + cropBox.w, cropBox.y + (cropBox.h / 3) * i);
      ctx.stroke();
    }
  }, [cropBox, imgLoaded]);

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const mx = e.clientX - rect.left, my = e.clientY - rect.top;
    if (mx >= cropBox.x && mx <= cropBox.x + cropBox.w && my >= cropBox.y && my <= cropBox.y + cropBox.h) {
      setDragging(true);
      dragStart.current = { mx, my, cx: cropBox.x, cy: cropBox.y };
    }
  };
  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!dragging || !dragStart.current) return;
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const dx = (e.clientX - rect.left) - dragStart.current.mx;
    const dy = (e.clientY - rect.top)  - dragStart.current.my;
    setCropBox((prev) => ({
      ...prev,
      x: Math.max(0, Math.min(canvas.width  - prev.w, dragStart.current!.cx + dx)),
      y: Math.max(0, Math.min(canvas.height - prev.h, dragStart.current!.cy + dy)),
    }));
  };
  const handleMouseUp = () => setDragging(false);

  const handleApply = async () => {
    const canvas = canvasRef.current; const img = imgRef.current;
    if (!canvas || !img) return;
    setApplying(true);

    // Relative fractions for the primary photo
    const fracX = cropBox.x / canvas.width;
    const fracY = cropBox.y / canvas.height;
    const fracW = cropBox.w / canvas.width;
    const fracH = cropBox.h / canvas.height;

    const targets: StagedPhoto[] = applyToAll
      ? [photo, ...eligibleOthers]
      : [photo];

    setProgress({ done: 0, total: targets.length });

    const updates: CropUpdate[] = [];
    for (let i = 0; i < targets.length; i++) {
      const p = targets[i];
      try {
        const targetImg = p.id === photo.id ? img : await loadImageElement(p.previewUrl);
        const { objectPath, blobUrl } = await cropAndUpload(targetImg, fracX, fracY, fracW, fracH, p.fileName);
        updates.push({ id: p.id, objectPath, previewUrl: blobUrl });
      } catch (err) {
        console.error("Crop failed for", p.fileName, err);
      }
      setProgress({ done: i + 1, total: targets.length });
    }

    onCropped(updates);
    setApplying(false);
    setProgress(null);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !applying && onClose()}>
      <DialogContent className="max-w-[680px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Crop className="h-4 w-4" /> Crop Photo</DialogTitle>
          <DialogDescription>Drag the crop area to reposition it. The cropped image will be uploaded and replace the staged photo.</DialogDescription>
        </DialogHeader>

        <div className="flex gap-2 flex-wrap">
          {RATIOS.map((r, i) => (
            <button key={r.label} onClick={() => setRatioIdx(i)}
              className={`px-3 py-1 text-sm rounded-md border font-medium transition-colors
                ${i === ratioIdx ? "bg-primary text-primary-foreground border-primary" : "border-border hover:border-primary/50 hover:bg-muted/30"}`}>
              {r.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-center bg-black/10 rounded-lg overflow-hidden min-h-[200px]">
          {!imgLoaded
            ? <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            : <canvas ref={canvasRef} className="cursor-move max-w-full"
                onMouseDown={handleMouseDown} onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp} onMouseLeave={handleMouseUp} />
          }
        </div>

        {eligibleOthers.length > 0 && (
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <Checkbox checked={applyToAll} onCheckedChange={(v) => setApplyToAll(!!v)} />
            <span className="text-sm">Apply this crop to all {eligibleOthers.length + 1} staged photos</span>
            <span className="text-xs text-muted-foreground">(same proportional region on each)</span>
          </label>
        )}

        {progress && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Cropping {progress.done}/{progress.total}…
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={applying}>Cancel</Button>
          <Button onClick={handleApply} disabled={applying || !imgLoaded}>
            {applying
              ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Applying…</>
              : applyToAll ? `Apply to all ${eligibleOthers.length + 1} photos` : "Apply Crop"
            }
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Filename stamp confirmation modal
// ─────────────────────────────────────────────────────────────────────────────
function FilenameStampConfirmModal({
  filenamePhotos,
  onApply,
  onSkip,
  onClose,
}: {
  filenamePhotos: StagedPhoto[];
  onApply: () => void;
  onSkip: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Filename dates detected</DialogTitle>
          <DialogDescription>
            {filenamePhotos.length === 1
              ? "1 photo has no EXIF date data."
              : `${filenamePhotos.length} photos have no EXIF date data.`}{" "}
            The date was parsed from the filename instead. Verify the dates below before stamping.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-52 overflow-y-auto rounded border text-sm">
          <table className="w-full">
            <thead className="bg-muted sticky top-0">
              <tr>
                <th className="text-left px-3 py-1.5 font-medium text-muted-foreground">Filename</th>
                <th className="text-left px-3 py-1.5 font-medium text-muted-foreground">Parsed date</th>
              </tr>
            </thead>
            <tbody>
              {filenamePhotos.map((p) => (
                <tr key={p.id} className="border-t">
                  <td className="px-3 py-1.5 font-mono text-xs truncate max-w-[200px]" title={p.fileName}>
                    {p.fileName}
                  </td>
                  <td className="px-3 py-1.5 whitespace-nowrap">
                    {p.dateTaken ? format(new Date(p.dateTaken), "yyyy/MM/dd  HH:mm") : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={onSkip}>
            Use file modified date instead
          </Button>
          <Button onClick={onApply}>
            Apply filename dates
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Quality badge
// ─────────────────────────────────────────────────────────────────────────────
function QualityBadge({ q }: { q: PhotoQuality }) {
  const score = Math.round(q.score);
  const color = score >= 70 ? "text-green-400" : score >= 45 ? "text-amber-400" : "text-red-400";
  return (
    <div className={`absolute bottom-0 left-0 right-0 text-[9px] font-bold text-center leading-none pb-0.5 bg-black/60 ${color}`}>
      {score}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// File-size helpers
// ─────────────────────────────────────────────────────────────────────────────
function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

interface ResizeTarget {
  previewUrl: string;
  fileSize: number | null;
  fileName: string;
}

async function resizePhoto(
  target: ResizeTarget,
  maxBytes: number,
): Promise<{ objectPath: string; previewUrl: string; fileSize: number }> {
  const img = await loadImageElement(target.previewUrl);

  const encode = async (scale: number, quality: number): Promise<Blob> => {
    const w = Math.max(64, Math.round(img.naturalWidth * scale));
    const h = Math.max(64, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d")!.drawImage(img, 0, 0, w, h);
    return new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("toBlob failed"))),
        "image/jpeg",
        quality,
      ),
    );
  };

  // Binary search: find the largest dimension scale that keeps the file ≤ maxBytes.
  // This maximises quality — the result will be as close to maxBytes as possible.
  const HIGH_Q = 0.92;
  let lo = 0.05;
  let hi = 1.0;
  let bestBlob: Blob | null = null;

  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    const blob = await encode(mid, HIGH_Q);
    if (blob.size <= maxBytes) {
      bestBlob = blob;
      lo = mid; // fits — try a larger scale
    } else {
      hi = mid; // too big — try a smaller scale
    }
    if (hi - lo < 0.015) break; // converged
  }

  if (!bestBlob) {
    // Even the smallest scale (0.05) is over the limit — reduce quality too.
    let q = 0.75;
    for (let i = 0; i < 8; i++) {
      const blob = await encode(lo, q);
      if (blob.size <= maxBytes) { bestBlob = blob; break; }
      q = Math.max(0.3, q - 0.12);
    }
  }

  if (!bestBlob) throw new Error("Could not reduce image below target size");

  const fileName = target.fileName.replace(/\.[^.]+$/, "_resized.jpg");
  const file = new File([bestBlob], fileName, { type: "image/jpeg" });
  const objectPath = await uploadFile(file);
  return { objectPath, previewUrl: `/api/storage${objectPath}`, fileSize: bestBlob.size };
}

// ─────────────────────────────────────────────────────────────────────────────
// Aspect-ratio helpers
// ─────────────────────────────────────────────────────────────────────────────
/** Parse a "W:H" string into a numeric ratio (W/H). Returns null if invalid. */
function parseRatio(s: string | null | undefined): number | null {
  if (!s) return null;
  const m = s.match(/^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/);
  if (!m) return null;
  const w = Number(m[1]), h = Number(m[2]);
  return h > 0 ? w / h : null;
}

const RATIO_TOLERANCE = 0.04; // ±4% counts as compliant

/** True when a photo's pixel ratio is outside tolerance of the required ratio. */
function ratioNeedsCrop(width: number | null, height: number | null, required: number | null): boolean {
  if (required == null || width == null || height == null || width <= 0 || height <= 0) return false;
  const pr = width / height;
  return Math.abs(pr - required) > required * RATIO_TOLERANCE;
}

/** True when rotating 90° would bring the photo closer to the required ratio (orientation mismatch). */
function ratioOrientationMismatch(width: number | null, height: number | null, required: number | null): boolean {
  if (!ratioNeedsCrop(width, height, required) || required == null || !width || !height) return false;
  const pr = width / height;
  return Math.abs(pr - 1 / required) < Math.abs(pr - required);
}

/** Center-crop an image to the target ratio, upload it, and return the new asset info. */
async function autoCropToRatio(
  previewUrl: string,
  fileName: string,
  ratioVal: number,
): Promise<{ objectPath: string; previewUrl: string; fileSize: number; width: number; height: number }> {
  const img = await loadImageElement(previewUrl);
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const curr = iw / ih;
  let cw = iw, ch = ih;
  if (curr > ratioVal) { cw = ih * ratioVal; ch = ih; }
  else { cw = iw; ch = iw / ratioVal; }
  const sx = (iw - cw) / 2, sy = (ih - ch) / 2;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(cw);
  canvas.height = Math.round(ch);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, sx, sy, cw, ch, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/jpeg", 0.92),
  );
  const file = new File([blob], fileName.replace(/\.[^.]+$/, "_cropped.jpg"), { type: "image/jpeg" });
  const objectPath = await uploadFile(file);
  return { objectPath, previewUrl: `/api/storage${objectPath}`, fileSize: blob.size, width: canvas.width, height: canvas.height };
}

/** Rotate an image 90° clockwise, upload it, and return the new asset info. */
async function rotateAndUpload(
  previewUrl: string,
  fileName: string,
): Promise<{ objectPath: string; previewUrl: string; fileSize: number; width: number; height: number }> {
  const img = await loadImageElement(previewUrl);
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const canvas = document.createElement("canvas");
  canvas.width = ih;
  canvas.height = iw;
  const ctx = canvas.getContext("2d")!;
  ctx.translate(ih / 2, iw / 2);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(img, -iw / 2, -ih / 2);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob failed"))), "image/jpeg", 0.92),
  );
  const file = new File([blob], fileName.replace(/\.[^.]+$/, "_rotated.jpg"), { type: "image/jpeg" });
  const objectPath = await uploadFile(file);
  return { objectPath, previewUrl: `/api/storage${objectPath}`, fileSize: blob.size, width: canvas.width, height: canvas.height };
}

// ─────────────────────────────────────────────────────────────────────────────
// Requirements persistence (last-used across sessions)
// ─────────────────────────────────────────────────────────────────────────────
const REQUIREMENTS_KEY = "photo-log:requirements:last";

function loadLastRequirements(): PhotoRequirements | null {
  try {
    const raw = localStorage.getItem(REQUIREMENTS_KEY);
    if (!raw) return null;
    const r = JSON.parse(raw);
    return {
      aspectRatio: typeof r.aspectRatio === "string" ? r.aspectRatio : null,
      maxSizeMB: typeof r.maxSizeMB === "number" ? r.maxSizeMB : null,
      stampRequired: !!r.stampRequired,
    };
  } catch {
    return null;
  }
}

function saveLastRequirements(r: PhotoRequirements) {
  try { localStorage.setItem(REQUIREMENTS_KEY, JSON.stringify(r)); } catch {}
}

// ─────────────────────────────────────────────────────────────────────────────
// Drop Zone
// ── Similar-pair detection ────────────────────────────────────────────────────
// Returns pairs of unassigned photos taken within SIMILAR_WINDOW_MS of each
// other. These are very likely duplicate shots of the same subject and are the
// only ones where auto-select makes sense.
const SIMILAR_WINDOW_MS = 15_000; // 15 seconds

function findSimilarPairs(photos: StagedPhoto[]): [StagedPhoto, StagedPhoto][] {
  const eligible = photos
    .filter((p) => !p.assigned && !p.hidden && !p.error && p.quality)
    .filter((p) => p.dateTaken != null)
    .sort((a, b) => (a.dateTaken ?? 0) - (b.dateTaken ?? 0));

  const pairs: [StagedPhoto, StagedPhoto][] = [];
  const used = new Set<string>();
  for (let i = 0; i < eligible.length - 1; i++) {
    if (used.has(eligible[i].id)) continue;
    const a = eligible[i];
    const b = eligible[i + 1];
    if (used.has(b.id)) continue;
    if (Math.abs((b.dateTaken ?? 0) - (a.dateTaken ?? 0)) <= SIMILAR_WINDOW_MS) {
      pairs.push([a, b]);
      used.add(a.id);
      used.add(b.id);
    }
  }
  return pairs;
}

// ─────────────────────────────────────────────────────────────────────────────
// Sortable thumbnail card (used in DropZone thumbnail strip)
// ─────────────────────────────────────────────────────────────────────────────
function SortableThumbnail({
  photo,
  children,
}: {
  photo: StagedPhoto;
  children: React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: photo.id });
  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.4 : 1,
        zIndex: isDragging ? 10 : undefined,
      }}
      className="flex flex-col items-center gap-1 w-20 touch-none"
      {...attributes}
      {...listeners}
    >
      {children}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
function DropZone({
  staged, onFiles, onAssign, onRemove, onReorder, onAutoSelect, onCropRequest,
  onStampDates, onDownloadAll, onClearSession, onUploadAll,
  showHidden, onToggleShowHidden, stampingProgress, downloadingAll,
  pendingAssign, requirements, onRequirementsChange, resizingIds, onResizeRequest,
  onAutoCrop, onRotate, onFixAll, correcting,
  matchWarning, onDismissMatchWarning, autoSelecting, onImportBelow,
  logPrefix, logPad,
}: {
  staged: StagedPhoto[];
  onFiles: (files: File[]) => void;
  onAssign: (photo: StagedPhoto) => void;
  onRemove: (id: string) => void;
  onReorder: (newVisibleIds: string[]) => void;
  onAutoSelect: () => void;
  onCropRequest: (photo: StagedPhoto) => void;
  onStampDates: () => void;
  onDownloadAll: () => void;
  onClearSession: () => void;
  onUploadAll: () => void;
  showHidden: boolean;
  onToggleShowHidden: () => void;
  stampingProgress: { done: number; total: number } | null;
  downloadingAll: boolean;
  pendingAssign: StagedPhoto | null;
  requirements: PhotoRequirements;
  onRequirementsChange: (r: PhotoRequirements) => void;
  resizingIds: Set<string>;
  onResizeRequest: (photos: StagedPhoto[]) => void;
  onAutoCrop: (photos: StagedPhoto[]) => void;
  onRotate: (photo: StagedPhoto) => void | Promise<void>;
  onFixAll: () => void;
  correcting: { phase: string; done: number; total: number } | null;
  matchWarning: { entryNums: string[]; fileNames: string[] } | null;
  onDismissMatchWarning: () => void;
  autoSelecting: boolean;
  onImportBelow: () => void;
  logPrefix?: string | null;
  logPad?: number | null;
}) {
  const [dragging, setDragging] = useState(false);
  const thumbSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );
  const [requirementsOpen, setRequirementsOpen] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault(); setDragging(false);
    const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith("image/"));
    if (files.length) onFiles(files);
  }, [onFiles]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).filter((f) => f.type.startsWith("image/"));
    if (files.length) onFiles(files);
    e.target.value = "";
  };

  const hiddenCount = staged.filter((p) => p.hidden).length;
  const visible = (showHidden ? staged : staged.filter((p) => !p.hidden)).filter((p) => !p.assigned);
  const unassigned = staged.filter((p) => !p.assigned && !p.hidden);

  // ── Requirements & correction sets (order: CROP → RESIZE → STAMP) ──
  const reqRatio = parseRatio(requirements.aspectRatio);
  const maxFileSizeBytes = requirements.maxSizeMB ? requirements.maxSizeMB * 1024 * 1024 : null;
  const correctable = staged.filter((p) => !p.assigned && !p.hidden && !p.error && !p.uploading && !!p.objectPath);
  // allActive includes blob-only photos (not yet uploaded) for ratio/size checks —
  // crop, resize, and stamp utilities all operate on previewUrl so blob URLs work fine.
  const allActive = staged.filter((p) => !p.assigned && !p.hidden && !p.error && !p.uploading);
  const cropNeeded = reqRatio != null
    ? allActive.filter((p) => ratioNeedsCrop(p.width, p.height, reqRatio))
    : [];
  // Photos whose dimensions haven't loaded yet — keep locked until they resolve.
  const dimsPending = reqRatio != null
    ? allActive.filter((p) => p.width == null || p.height == null)
    : [];
  const orientationWarn = cropNeeded.filter((p) => ratioOrientationMismatch(p.width, p.height, reqRatio));
  // All active photos that exceed the limit (blob or uploaded — resizePhoto works on either).
  const oversized = maxFileSizeBytes
    ? allActive.filter((p) => p.fileSize != null && p.fileSize > maxFileSizeBytes)
    : [];
  const stampNeeded = requirements.stampRequired
    ? correctable.filter((p) => !p.stamped)
    : [];
  const cropDone = cropNeeded.length === 0 && dimsPending.length === 0;
  const resizeUnlocked = cropDone;
  const stampUnlocked = cropDone && oversized.length === 0;
  const anyToFix = cropNeeded.length > 0 || oversized.length > 0 || stampNeeded.length > 0;
  const busy = !!correcting || resizingIds.size > 0 || !!stampingProgress;
  const allAnalyzed = staged.length >= 2 && staged.every((p) => !p.analyzingQuality && (p.quality || p.error));
  const similarPairs = allAnalyzed ? findSimilarPairs(staged) : [];
  const readyToDownload = staged.filter((p) => !p.hidden && !!p.objectPath);

  return (
    <Card className="shadow-xs border-primary/20">
      <CardContent className="p-4 flex flex-col gap-3">
        {/* Top action row — Fix All + stats, only when relevant */}
        {(anyToFix || hiddenCount > 0 || unassigned.length > 0) && (
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              {anyToFix && (
                <Button size="sm" className="h-7 gap-1.5 text-xs" onClick={onFixAll} disabled={busy}
                  title="Run all needed corrections in order: crop → resize → stamp">
                  {correcting
                    ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> {correcting.phase} {correcting.done}/{correcting.total}…</>
                    : <><Wand2 className="h-3.5 w-3.5" /> Fix all</>}
                </Button>
              )}
              {hiddenCount > 0 && (
                <button onClick={onToggleShowHidden}
                  className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
                  {showHidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {showHidden ? "Hide rejected" : `Show ${hiddenCount} hidden`}
                </button>
              )}
            </div>
            {unassigned.length > 0 && (
              <span className="text-xs text-muted-foreground">
                {unassigned.length} unassigned · click to assign
              </span>
            )}
          </div>
        )}

        {/* Photo Requirements — collapsible */}
        <div className="rounded-lg border border-border bg-muted/5">
          <button
            className="w-full flex items-center justify-between px-3 py-2.5 text-left"
            onClick={() => setRequirementsOpen((o) => !o)}
          >
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Photo Requirements</span>
              {!requirementsOpen && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  {requirements.aspectRatio && <span className="bg-muted rounded px-1.5 py-0.5">{requirements.aspectRatio}</span>}
                  {requirements.maxSizeMB && <span className="bg-muted rounded px-1.5 py-0.5">{requirements.maxSizeMB} MB</span>}
                  {requirements.stampRequired && <span className="bg-muted rounded px-1.5 py-0.5">stamp</span>}
                </div>
              )}
              {requirementsOpen && anyToFix && (
                <span className="text-xs text-orange-600">
                  {[
                    cropNeeded.length > 0 && `${cropNeeded.length} to crop`,
                    oversized.length > 0 && `${oversized.length} oversized`,
                    stampNeeded.length > 0 && `${stampNeeded.length} to stamp`,
                  ].filter(Boolean).join(" · ")}
                </span>
              )}
            </div>
            <ChevronDown className={`h-4 w-4 text-muted-foreground transition-transform ${requirementsOpen ? "rotate-180" : ""}`} />
          </button>

          {requirementsOpen && (
            <div className="px-3 pb-3 grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-border pt-3">

              {/* Required Aspect Ratio (CROP) */}
              <div className="flex flex-col gap-2">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Required Aspect Ratio</div>
                <div className="flex items-center gap-1.5">
                  <select
                    value={requirements.aspectRatio ?? ""}
                    onChange={(e) => onRequirementsChange({ ...requirements, aspectRatio: e.target.value || null })}
                    className="h-7 rounded border border-border bg-background px-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    <option value="">No requirement</option>
                    {RATIOS.map((r) => (
                      <option key={r.label} value={r.label}>{r.label}</option>
                    ))}
                  </select>
                  {reqRatio != null && (
                    <span className={`text-xs ${cropNeeded.length > 0 ? "text-orange-600" : "text-green-600"}`}>
                      {cropNeeded.length > 0 ? `${cropNeeded.length} to crop` : "✓ all match"}
                    </span>
                  )}
                </div>
                {orientationWarn.length > 0 && (
                  <div className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-1.5 py-1 flex items-center justify-between gap-1">
                    <span className="flex items-center gap-1"><AlertTriangle className="h-3 w-3 shrink-0" /> {orientationWarn.length} sideways</span>
                    <button
                      className="underline hover:no-underline disabled:opacity-50"
                      disabled={busy}
                      onClick={async () => { for (const p of orientationWarn) await onRotate(p); }}
                      title="Rotate sideways photos 90° before cropping"
                    >Rotate all</button>
                  </div>
                )}
                <Button size="sm" variant="outline" className="h-7 gap-1.5 text-xs mt-auto"
                  disabled={cropNeeded.length === 0 || busy}
                  onClick={() => onAutoCrop(cropNeeded)}
                  title="Auto center-crop all non-compliant photos to the required ratio">
                  {correcting?.phase === "Cropping"
                    ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Cropping…</>
                    : <><Crop className="h-3.5 w-3.5" /> Crop photo{cropNeeded.length > 0 ? ` (${cropNeeded.length})` : ""}</>}
                </Button>
              </div>

              {/* Max Size (RESIZE) */}
              <div className="flex flex-col gap-2">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Max Size</div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min="0.1"
                    step="0.1"
                    placeholder="MB"
                    value={requirements.maxSizeMB ?? ""}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      onRequirementsChange({ ...requirements, maxSizeMB: isNaN(v) || v <= 0 ? null : v });
                    }}
                    className="w-16 h-7 px-1.5 text-xs rounded border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                  <span className="text-xs text-muted-foreground">MB</span>
                  {maxFileSizeBytes != null && (
                    <span className={`text-xs ${oversized.length > 0 ? "text-orange-600" : "text-green-600"}`}>
                      {oversized.length > 0 ? `${oversized.length} oversized` : "✓ all OK"}
                    </span>
                  )}
                </div>
                <Button size="sm" variant="outline"
                  className="h-7 gap-1.5 text-xs mt-auto border-orange-400/60 text-orange-600 hover:bg-orange-50 hover:border-orange-500 disabled:border-border disabled:text-muted-foreground"
                  disabled={oversized.length === 0 || !resizeUnlocked || busy}
                  onClick={() => onResizeRequest(oversized)}
                  title={!resizeUnlocked ? "Crop photos to the required ratio first" : "Resize oversized photos under the max size"}>
                  {resizingIds.size > 0
                    ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Resizing…</>
                    : <><Minimize2 className="h-3.5 w-3.5" /> Resize oversized{oversized.length > 0 ? ` (${oversized.length})` : ""}</>}
                </Button>
              </div>

              {/* Date & Time Stamp (STAMP) */}
              <div className="flex flex-col gap-2">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Date &amp; Time Stamp</div>
                <label className="flex items-center gap-1.5 cursor-pointer select-none text-xs text-foreground">
                  <input
                    type="checkbox"
                    className="h-3.5 w-3.5 rounded accent-primary cursor-pointer"
                    checked={requirements.stampRequired}
                    onChange={(e) => onRequirementsChange({ ...requirements, stampRequired: e.target.checked })}
                  />
                  Stamp required
                  {requirements.stampRequired && (
                    <span className={`ml-1 ${stampNeeded.length > 0 ? "text-orange-600" : "text-green-600"}`}>
                      {stampNeeded.length > 0 ? `${stampNeeded.length} to stamp` : "✓ all stamped"}
                    </span>
                  )}
                </label>
                <Button size="sm" variant="outline" className="h-7 gap-1.5 text-xs mt-auto"
                  disabled={stampNeeded.length === 0 || !stampUnlocked || busy}
                  onClick={onStampDates}
                  title={!stampUnlocked ? "Crop and resize photos first" : "Apply date/time stamp to photos"}>
                  {stampingProgress
                    ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Stamping {stampingProgress.done}/{stampingProgress.total}…</>
                    : <><Clock className="h-3.5 w-3.5" /> Apply stamp{stampNeeded.length > 0 ? ` (${stampNeeded.length})` : ""}</>}
                </Button>
              </div>

            </div>
          )}
        </div>

        {/* Photo Drop Zone — full width, below requirements */}
        <div
          className={`rounded-lg border-2 border-dashed transition-colors cursor-pointer
            ${dragging ? "border-primary bg-primary/5" : "border-border hover:border-primary/50 hover:bg-muted/10"}`}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
        >
          <input ref={inputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleInputChange} />
          <div className="flex items-center justify-between px-4 py-3 gap-3">
            <div className="flex items-center gap-2 text-muted-foreground select-none">
              <Upload className="h-5 w-5 opacity-50 shrink-0" />
              <span className="text-sm">{staged.length === 0 ? "Drop photos or click to browse" : "Drop more photos"}</span>
            </div>
            <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
              {(() => {
                const pendingCount = staged.filter((p) => p.file && !p.objectPath && !p.uploading && !p.error).length;
                const uploadingCount = staged.filter((p) => p.uploading).length;
                if (pendingCount === 0 && uploadingCount === 0) return null;
                return (
                  <Button size="sm" className="h-7 gap-1.5 text-xs" onClick={onUploadAll} disabled={uploadingCount > 0}>
                    {uploadingCount > 0
                      ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> {uploadingCount} uploading…</>
                      : <><Upload className="h-3.5 w-3.5" /> Upload {pendingCount}</>}
                  </Button>
                );
              })()}
              {staged.length > 0 && (
                <button
                  className="text-xs font-medium text-primary hover:text-primary/70 transition-colors"
                  onClick={onImportBelow}
                  title="Auto-assign all uploaded photos to matching log entries below"
                >
                  import below
                </button>
              )}
              {readyToDownload.length > 0 && (
                <Button size="sm" variant="outline" className="h-7 gap-1.5 text-xs" onClick={onDownloadAll} disabled={downloadingAll}>
                  {downloadingAll
                    ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    : <><Download className="h-3.5 w-3.5" /> {readyToDownload.length}</>}
                </Button>
              )}
              {staged.length > 0 && (
                <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive" onClick={onClearSession}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* No-match warning */}
        {matchWarning && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 flex flex-col gap-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <AlertCircle className="h-4 w-4 text-amber-600 flex-shrink-0" />
                <span className="text-sm font-semibold text-amber-800">No matches found</span>
              </div>
              <button onClick={onDismissMatchWarning} className="text-amber-500 hover:text-amber-700 p-0.5 flex-shrink-0">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="text-xs text-amber-700">
              None of the dropped files matched a log entry by photo number. The matcher compares the <strong>filename (without extension)</strong> directly to the Photo # column in the log entries below.
            </p>
            <div className="grid grid-cols-2 gap-4 mt-1">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-amber-700 mb-1.5">Photo #s in log</div>
                <div className="flex flex-wrap gap-1">
                  {matchWarning.entryNums.map((n) => (
                    <span key={n} className="font-mono text-[10px] bg-amber-100 border border-amber-200 text-amber-800 rounded px-1.5 py-0.5">{n}</span>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-amber-700 mb-1.5">Dropped filenames</div>
                <div className="flex flex-col gap-0.5">
                  {matchWarning.fileNames.map((n) => (
                    <span key={n} className="font-mono text-[10px] text-amber-700 truncate">{n}</span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Thumbnail strip — drag to reorder */}
        {visible.length > 0 && (
          <DndContext
            sensors={thumbSensors}
            collisionDetection={closestCenter}
            onDragEnd={(event: DragEndEvent) => {
              const { active, over } = event;
              if (over && active.id !== over.id) {
                const oldIdx = visible.findIndex((p) => p.id === active.id);
                const newIdx = visible.findIndex((p) => p.id === over.id);
                if (oldIdx !== -1 && newIdx !== -1) {
                  onReorder(arrayMove(visible, oldIdx, newIdx).map((p) => p.id));
                }
              }
            }}
          >
            <SortableContext items={visible.map((p) => p.id)} strategy={rectSortingStrategy}>
              <div className="flex flex-wrap gap-2 max-h-[360px] overflow-y-auto pr-1">
                {visible.map((photo) => {
                  const isPending = pendingAssign?.id === photo.id;
                  const canAssign = !photo.assigned && !photo.uploading && !photo.error && !!photo.objectPath;
                  return (
                    <SortableThumbnail key={photo.id} photo={photo}>
                      <div
                        className={`relative w-20 h-20 rounded overflow-hidden border-2 flex-shrink-0 transition-all
                          ${photo.hidden ? "opacity-40" : ""}
                          ${isPending ? "border-primary shadow-md shadow-primary/30" : canAssign ? "border-border cursor-pointer hover:border-primary/60" : "border-border"}`}
                        onClick={() => canAssign && onAssign(photo)}
                        title={isPending ? "Selected — click a log row to assign, or Crop/Deselect above" : canAssign ? "Click to assign to a log row" : undefined}
                      >
                        <img src={photo.previewUrl} alt={photo.fileName} className="w-full h-full object-cover" />
                        {(photo.uploading || photo.analyzingQuality) && (
                          <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                            <Loader2 className="h-4 w-4 text-white animate-spin" />
                          </div>
                        )}
                        {!photo.objectPath && !photo.uploading && !photo.error && !photo.analyzingQuality && (
                          <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                            <Upload className="h-4 w-4 text-white/80" />
                          </div>
                        )}
                        {photo.assigned && !photo.uploading && (
                          <div className="absolute inset-0 bg-green-500/20 flex items-center justify-center">
                            <Check className="h-5 w-5 text-green-500 drop-shadow" />
                          </div>
                        )}
                        {photo.error && (
                          <div className="absolute inset-0 bg-destructive/20 flex items-center justify-center">
                            <X className="h-4 w-4 text-destructive" />
                          </div>
                        )}
                        {photo.stamped && (
                          <div className="absolute top-0 left-0 bg-black/60 rounded-br px-0.5">
                            <Clock className="h-2.5 w-2.5 text-orange-400" />
                          </div>
                        )}
                        {photo.quality && !photo.uploading && (
                          <QualityBadge q={photo.quality} />
                        )}
                        {maxFileSizeBytes && photo.fileSize != null && photo.fileSize > maxFileSizeBytes && (
                          <div className="absolute bottom-0 right-0 bg-orange-500/90 rounded-tl px-1 py-0.5 leading-none">
                            <span className="text-[8px] font-bold text-white">{formatBytes(photo.fileSize)}</span>
                          </div>
                        )}
                        {resizingIds.has(photo.id) && (
                          <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                            <Loader2 className="h-4 w-4 text-white animate-spin" />
                          </div>
                        )}
                      </div>
                      <span className="text-[9px] font-mono text-muted-foreground text-center leading-tight w-full truncate px-0.5" title={photo.fileName}>
                        {photo.fileName}
                      </span>
                      {photo.preMatchLabel && !photo.assigned && (
                        <span className="text-[8px] font-mono text-emerald-600 text-center leading-tight" title={`Will assign to: ${photo.preMatchLabel}`}>
                          → {photo.preMatchLabel}
                        </span>
                      )}
                      <div className="flex items-center gap-0.5">
                        {canAssign && (
                          <button
                            onClick={() => onAssign(photo)}
                            className={`p-0.5 rounded transition-colors ${isPending ? "bg-primary text-white" : "text-muted-foreground hover:text-primary hover:bg-primary/10"}`}
                            title={isPending ? "Deselect" : "Select to assign"}
                          >
                            <ImageIcon className="h-3 w-3" />
                          </button>
                        )}
                        {!photo.uploading && !photo.analyzingQuality && !photo.assigned && !photo.error && !!photo.objectPath && (
                          <button onClick={() => onCropRequest(photo)}
                            className="p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
                            title="Crop">
                            <Crop className="h-3 w-3" />
                          </button>
                        )}
                        {maxFileSizeBytes && photo.fileSize != null && photo.fileSize > maxFileSizeBytes && !photo.uploading && !resizingIds.has(photo.id) && (
                          <button onClick={() => onResizeRequest([photo])}
                            className="p-0.5 rounded text-orange-500 hover:text-orange-600 hover:bg-orange-50 transition-colors"
                            title={`Resize to under ${formatBytes(maxFileSizeBytes)}`}>
                            <Minimize2 className="h-3 w-3" />
                          </button>
                        )}
                        {!photo.uploading && (
                          <button onClick={() => onRemove(photo.id)}
                            className="p-0.5 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                            title="Remove">
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </SortableThumbnail>
                  );
                })}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Photo detail modal — large preview + editable fields
// ─────────────────────────────────────────────────────────────────────────────
function PhotoDetailModal({
  entry,
  logId,
  onClose,
}: {
  entry: any;
  logId: number;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const updateEntry = useUpdatePhotoEntry();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [uploading, setUploading] = useState(false);
  const [category, setCategory] = useState<string>(entry.category ?? "");
  const [entryType, setEntryType] = useState<"inventory" | "defect">(entry.entryType ?? "inventory");
  const [description, setDescription] = useState<string>(entry.description ?? "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [currentPhotoUrl, setCurrentPhotoUrl] = useState<string | null>(entry.photoUrl ?? null);

  const previewSrc = currentPhotoUrl ? `/api/storage${currentPhotoUrl}` : null;

  const handleReplace = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const objectPath = await uploadFile(file);
      await new Promise<void>((resolve) => {
        updateEntry.mutate(
          { logId, id: entry.id, data: { photoUrl: objectPath } },
          {
            onSuccess: () => {
              queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(logId) });
              setCurrentPhotoUrl(objectPath);
              resolve();
            },
            onError: () => resolve(),
          }
        );
      });
    } catch {}
    finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSave = () => {
    setSaving(true);
    updateEntry.mutate(
      {
        logId, id: entry.id,
        data: { category: category || undefined, entryType, description: description || undefined },
      },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(logId) });
          setSaving(false);
          setSaved(true);
          setTimeout(() => { setSaved(false); onClose(); }, 700);
        },
        onError: () => setSaving(false),
      }
    );
  };

  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-2xl" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle className="truncate">
            {entry.category
              ? <span className="text-muted-foreground font-normal">{entry.category} · </span>
              : null}
            {entry.description || entry.photoNumber || "Photo Entry"}
          </DialogTitle>
        </DialogHeader>

        {/* Photo preview */}
        <div className="relative w-full rounded-lg overflow-hidden bg-muted/30 border flex items-center justify-center min-h-[180px] max-h-[420px]">
          {uploading ? (
            <div className="flex items-center gap-2 text-muted-foreground py-12">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="text-sm">Uploading…</span>
            </div>
          ) : previewSrc ? (
            <img src={previewSrc} alt={entry.description || "photo"} className="max-w-full max-h-[420px] object-contain" />
          ) : (
            <div className="flex flex-col items-center gap-2 text-muted-foreground py-12">
              <ImageIcon className="h-10 w-10 opacity-30" />
              <span className="text-sm">No photo assigned</span>
            </div>
          )}
        </div>

        <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleReplace} />

        <Button
          variant="outline" size="sm" className="self-start gap-1.5"
          onClick={() => fileInputRef.current?.click()} disabled={uploading}
        >
          <Upload className="h-3.5 w-3.5" />
          {previewSrc ? "Replace photo" : "Upload photo"}
        </Button>

        {/* Edit fields */}
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium">Category</label>
            <input
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-8 w-full rounded-md border border-input bg-background px-3 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              placeholder="e.g. Looking From Deck"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium">Photo type</label>
            <div className="flex rounded-md border overflow-hidden h-8">
              <button
                onClick={() => setEntryType("inventory")}
                className={`flex-1 text-xs font-medium transition-colors ${entryType === "inventory" ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:text-foreground"}`}
              >
                Inventory
              </button>
              <button
                onClick={() => setEntryType("defect")}
                className={`flex-1 text-xs font-medium transition-colors border-l ${entryType === "defect" ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:text-foreground"}`}
              >
                Defect
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium">Description</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) handleSave(); }}
            className="min-h-[72px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
            placeholder="Description…"
          />
          <p className="text-xs text-muted-foreground">⌘↵ to save</p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving || saved}>
            {saved
              ? <><Check className="h-3.5 w-3.5 mr-1.5" />Saved</>
              : saving
              ? <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />Saving…</>
              : "Save Changes"
            }
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Photo thumbnail cell (in table) — click to open detail modal
// ─────────────────────────────────────────────────────────────────────────────
function PhotoCell({ entry, logId }: { entry: any; logId: number }) {
  const [modalOpen, setModalOpen] = useState(false);
  const imgSrc = entry.photoUrl ? `/api/storage${entry.photoUrl}` : null;
  return (
    <>
      <div
        className="relative w-16 h-16 flex items-center justify-center rounded border border-dashed border-border cursor-pointer hover:border-primary/60 hover:bg-muted/30 transition-colors group"
        onClick={() => setModalOpen(true)}
        title="Click to view / edit photo"
      >
        {imgSrc ? (
          <>
            <img src={imgSrc} alt={entry.description || "photo"} className="w-full h-full object-cover rounded" loading="lazy" decoding="async" />
            <div className="absolute inset-0 bg-black/40 rounded opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
              <Eye className="h-4 w-4 text-white" />
            </div>
          </>
        ) : (
          <ImageIcon className="h-5 w-5 text-muted-foreground group-hover:text-primary transition-colors" />
        )}
      </div>
      {modalOpen && (
        <PhotoDetailModal entry={entry} logId={logId} onClose={() => setModalOpen(false)} />
      )}
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Sortable entry row (drag handle + all data cells)
// ─────────────────────────────────────────────────────────────────────────────
function SortableEntryRow({ entry, logId, pendingAssign, onRowClick }: {
  entry: any;
  logId: number;
  pendingAssign: StagedPhoto | null;
  onRowClick: (entry: any) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: entry.id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 10 : 0,
    opacity: isDragging ? 0.8 : 1,
  };
  const isTarget = !!pendingAssign && !entry.photoUrl;
  return (
    <TableRow
      ref={setNodeRef}
      style={style}
      className={`transition-colors ${isTarget ? "bg-primary/10 hover:bg-primary/20 cursor-pointer ring-1 ring-inset ring-primary/30" : "hover:bg-muted/30"}`}
      onClick={() => isTarget && onRowClick(entry)}
      title={isTarget ? `Assign "${pendingAssign!.fileName}" to this row` : undefined}
    >
      <TableCell className="p-2 w-8 text-muted-foreground/40" onClick={(e) => e.stopPropagation()}>
        <span
          {...attributes}
          {...listeners}
          className="cursor-grab active:cursor-grabbing hover:text-muted-foreground transition-colors block p-0.5 rounded"
          title="Drag to reorder"
        >
          <GripVertical className="h-4 w-4" />
        </span>
      </TableCell>
      <TableCell className="p-2"><PhotoCell entry={entry} logId={logId} /></TableCell>
      <TableCell className="p-2 font-mono text-sm text-muted-foreground w-20">{entry.photoNumber || "—"}</TableCell>
      <TableCell className="p-2 text-sm font-medium w-32">{entry.category || ""}</TableCell>
      <TableCell className="p-2 text-sm max-w-xs">
        {entry.description || <span className="text-muted-foreground italic">No description</span>}
      </TableCell>
      <TableCell className="p-2 text-sm text-muted-foreground w-36">{entry.looking || entry.location || ""}</TableCell>
      <TableCell className="p-2 w-24">
        {entry.photoUrl ? (
          <div className="flex flex-col gap-0.5">
            <a
              href={`/api/storage${entry.photoUrl}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-primary hover:underline flex items-center gap-1"
              onClick={(e) => e.stopPropagation()}
            >
              View <ExternalLink className="h-3 w-3" />
            </a>
            {entry.photoName && (
              <span className="text-[10px] font-mono text-muted-foreground leading-tight">{entry.photoName}</span>
            )}
          </div>
        ) : isTarget
          ? <span className="text-xs text-primary font-medium animate-pulse">Click to assign</span>
          : <span className="text-xs text-muted-foreground">No photo</span>
        }
      </TableCell>
    </TableRow>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Log entries (table rows for one log, with drag-and-drop reordering)
// ─────────────────────────────────────────────────────────────────────────────
function LogEntries({ log, pendingAssign, onAssigned }: {
  log: any;
  pendingAssign: StagedPhoto | null;
  onAssigned: (entryId: number) => void;
}) {
  const queryClient = useQueryClient();
  const updateEntry = useUpdatePhotoEntry();
  const updateLog = useUpdatePhotoLog();
  const deleteLog = useDeletePhotoLog();
  const reorderEntries = useReorderPhotoEntries();
  const [confirmAction, setConfirmAction] = useState<"archive" | "delete" | null>(null);
  const [isActing, setIsActing] = useState(false);

  const { data: entries, isLoading } = useListPhotoEntries(log.id, {
    query: { enabled: true, queryKey: getListPhotoEntriesQueryKey(log.id) },
  });

  const [orderedEntries, setOrderedEntries] = useState<any[]>([]);
  useEffect(() => {
    if (entries) setOrderedEntries(entries);
  }, [entries]);

  const sensors = useSensors(useSensor(PointerSensor));

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setOrderedEntries((prev) => {
      const oldIndex = prev.findIndex((e) => e.id === active.id);
      const newIndex = prev.findIndex((e) => e.id === over.id);
      const next = arrayMove(prev, oldIndex, newIndex);
      queryClient.setQueryData(getListPhotoEntriesQueryKey(log.id), next);
      reorderEntries.mutate(
        { logId: log.id, data: { entries: next.map((e, i) => ({ id: e.id, sortOrder: i })) } },
        { onSuccess: () => queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(log.id) }) }
      );
      return next;
    });
  };

  const handleRowClick = (entry: any) => {
    if (!pendingAssign?.objectPath) return;
    updateEntry.mutate(
      { logId: log.id, id: entry.id, data: { photoUrl: pendingAssign.objectPath } },
      { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(log.id) }); onAssigned(entry.id); } }
    );
  };

  const handleArchiveConfirm = () => {
    setIsActing(true);
    updateLog.mutate(
      { id: log.id, data: { archived: true } },
      {
        onSuccess: () => queryClient.invalidateQueries({ queryKey: getListPhotoLogsQueryKey() }),
        onSettled: () => { setIsActing(false); setConfirmAction(null); },
      }
    );
  };

  const handleDeleteConfirm = () => {
    setIsActing(true);
    deleteLog.mutate(
      { id: log.id },
      {
        onSuccess: () => queryClient.invalidateQueries({ queryKey: getListPhotoLogsQueryKey() }),
        onSettled: () => { setIsActing(false); setConfirmAction(null); },
      }
    );
  };

  return (
    <>
      {/* DndContext wraps the whole table so its announcer div is not inside <tbody> */}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <Table>
          <TableHeader className="bg-card sticky top-0 z-10 shadow-sm">
            <TableRow>
              <TableHead className="w-8 px-2" title="Drag to reorder" />
              <TableHead className="w-16">Photo</TableHead>
              <TableHead className="w-20 font-mono text-xs">#</TableHead>
              <TableHead className="w-32">Category</TableHead>
              <TableHead>Description</TableHead>
              <TableHead className="w-36">Direction</TableHead>
              <TableHead className="w-24">Link / Name</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {/* Log metadata row */}
            <TableRow className="bg-primary/5 hover:bg-primary/5 pointer-events-none select-none">
              <TableCell colSpan={7} className="py-1.5 px-3">
                <div className="flex items-center gap-3">
                  <div className="flex flex-col gap-0 min-w-0">
                    <span className="text-sm font-bold font-mono text-foreground leading-tight">
                      {log.structureId || log.title || "Untitled"}
                    </span>
                    <span className="text-xs text-muted-foreground font-mono">Log #{log.id}</span>
                  </div>
                  {log.date && <span className="text-xs text-muted-foreground">{format(new Date(log.date + "T00:00:00"), "MMM d, yyyy")}</span>}
                  {log.state && <Badge variant="outline" className="text-xs py-0">{log.state}</Badge>}
                  <div className="ml-auto flex items-center gap-1 pointer-events-auto">
                    <Link href={`/logs/${log.id}`} className="flex items-center gap-1 text-xs text-primary hover:underline">
                      Open Log <ExternalLink className="h-3 w-3" />
                    </Link>
                    <Button
                      variant="ghost" size="sm"
                      className="h-6 gap-1 text-xs text-muted-foreground hover:text-foreground px-2"
                      onClick={() => setConfirmAction("archive")}
                    >
                      <Archive className="h-3 w-3" /> Archive
                    </Button>
                    <Button
                      variant="ghost" size="sm"
                      className="h-6 gap-1 text-xs text-destructive hover:text-destructive hover:bg-destructive/10 px-2"
                      onClick={() => setConfirmAction("delete")}
                    >
                      <Trash2 className="h-3 w-3" /> Delete
                    </Button>
                  </div>
                </div>
              </TableCell>
            </TableRow>
            {/* Entry rows */}
            {isLoading ? (
              <TableRow><TableCell colSpan={7} className="text-center py-4 text-muted-foreground">Loading entries…</TableCell></TableRow>
            ) : orderedEntries.length === 0 ? (
              <TableRow><TableCell colSpan={7} className="text-center py-3 text-muted-foreground italic text-sm">No entries in {log.title}</TableCell></TableRow>
            ) : (
              <SortableContext items={orderedEntries.map((e) => e.id)} strategy={verticalListSortingStrategy}>
                {orderedEntries.map((entry) => (
                  <SortableEntryRow
                    key={entry.id}
                    entry={entry}
                    logId={log.id}
                    pendingAssign={pendingAssign}
                    onRowClick={handleRowClick}
                  />
                ))}
              </SortableContext>
            )}
          </TableBody>
        </Table>
      </DndContext>

      {/* Archive / Delete confirmation — rendered outside the table to avoid invalid nesting */}
      <Dialog open={confirmAction !== null} onOpenChange={(open) => { if (!open && !isActing) setConfirmAction(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {confirmAction === "delete"
                ? <><Trash2 className="h-4 w-4 text-destructive" /> Delete Log #{log.id}?</>
                : <><Archive className="h-4 w-4" /> Archive Log #{log.id}?</>}
            </DialogTitle>
            <DialogDescription className="pt-1">
              {confirmAction === "delete" ? (
                <span className="flex items-start gap-2 text-destructive">
                  <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                  <span>
                    This will <strong>permanently delete</strong> the log and all its entries.
                    Any assigned photos remain in storage but will lose their log association.
                    This cannot be undone.
                  </span>
                </span>
              ) : (
                <span>
                  The log will be hidden from the dashboard and Photos section.
                  It can be restored at any time from the <strong>Archive</strong> page.
                </span>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setConfirmAction(null)} disabled={isActing}>
              Cancel
            </Button>
            {confirmAction === "delete" ? (
              <Button variant="destructive" onClick={handleDeleteConfirm} disabled={isActing}>
                {isActing ? <><Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> Deleting…</> : "Delete permanently"}
              </Button>
            ) : (
              <Button onClick={handleArchiveConfirm} disabled={isActing}>
                {isActing ? <><Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> Archiving…</> : "Archive log"}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Flat entries table — all entries from all active logs intermixed
// ─────────────────────────────────────────────────────────────────────────────
function LogEntryLoader({
  log,
  onEntries,
}: {
  log: any;
  onEntries: (logId: number, entries: any[]) => void;
}) {
  const { data } = useListPhotoEntries(log.id, {
    query: { queryKey: getListPhotoEntriesQueryKey(log.id) },
  });
  const onEntriesRef = useRef(onEntries);
  onEntriesRef.current = onEntries;
  useEffect(() => { onEntriesRef.current(log.id, data ?? []); }, [log.id, data]);
  return null;
}

// ── File size cell ────────────────────────────────────────────────────────────
function FileSizeCell({
  photoUrl, isTarget, maxFileSizeMB, logId, entryId, onSizeLoaded,
}: {
  photoUrl: string | null | undefined;
  isTarget: boolean;
  maxFileSizeMB?: number | null;
  logId?: number;
  entryId?: number;
  onSizeLoaded?: (size: number) => void;
}) {
  const [size, setSize] = useState<number | null>(null);
  const [resizing, setResizing] = useState(false);
  const updateEntry = useUpdatePhotoEntry();
  const queryClient = useQueryClient();
  const onSizeLoadedRef = useRef(onSizeLoaded);
  onSizeLoadedRef.current = onSizeLoaded;

  useEffect(() => {
    // Only fetch file size when the resize feature is active (maxFileSizeMB set).
    // Without this guard, every photo entry fires a HEAD request on mount,
    // causing dozens of concurrent API calls that slow the whole page down.
    if (!photoUrl || maxFileSizeMB == null) return;
    let cancelled = false;
    fetch(`/api/storage${photoUrl}`, { method: "HEAD" })
      .then((r) => {
        if (!cancelled) {
          const cl = r.headers.get("content-length");
          const bytes = cl ? parseInt(cl, 10) : null;
          setSize(bytes);
          if (bytes != null) onSizeLoadedRef.current?.(bytes);
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [photoUrl, maxFileSizeMB]);

  if (!photoUrl) {
    return isTarget
      ? <span className="text-xs text-primary font-medium animate-pulse">Click to assign</span>
      : <span className="text-xs text-muted-foreground/50">—</span>;
  }
  if (size === null) return <span className="text-xs text-muted-foreground/40">…</span>;

  const label = formatBytes(size);
  const maxBytes = maxFileSizeMB ? maxFileSizeMB * 1024 * 1024 : null;
  const oversized = maxBytes != null && size > maxBytes;

  const handleResize = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!photoUrl || !maxBytes || logId == null || entryId == null) return;
    setResizing(true);
    try {
      const fileName = photoUrl.split("/").pop() ?? "photo.jpg";
      const { objectPath, fileSize: newSize } = await resizePhoto(
        { previewUrl: `/api/storage${photoUrl}`, fileSize: size, fileName },
        maxBytes,
      );
      updateEntry.mutate(
        { logId, id: entryId, data: { photoUrl: objectPath } },
        {
          onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(logId) });
            setSize(newSize);
            onSizeLoadedRef.current?.(newSize);
          },
        },
      );
    } catch {
      // leave as-is on failure
    } finally {
      setResizing(false);
    }
  };

  return (
    <span className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
      {resizing ? (
        <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />
      ) : oversized ? (
        <>
          <span className="text-xs font-medium text-orange-500">{label}</span>
          {logId != null && entryId != null && (
            <button
              onClick={handleResize}
              className="p-0.5 rounded text-orange-500 hover:text-orange-600 hover:bg-orange-50 transition-colors"
              title={`Resize to under ${formatBytes(maxBytes!)}`}
            >
              <Minimize2 className="h-3 w-3" />
            </button>
          )}
        </>
      ) : (
        <a href={`/api/storage${photoUrl}`} target="_blank" rel="noopener noreferrer"
          className="text-xs text-muted-foreground hover:text-primary hover:underline transition-colors"
          title="Open file"
        >
          {label}
        </a>
      )}
    </span>
  );
}

// ── Editable description cell ──────────────────────────────────────────────────
function EditableDescription({
  entry,
  onSave,
}: {
  entry: any;
  onSave: (value: string) => void;
}) {
  const defaultValue = [entry.location, entry.description, entry.looking]
    .filter(Boolean).join(" ").trim();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(defaultValue);

  useEffect(() => {
    const next = [entry.location, entry.description, entry.looking]
      .filter(Boolean).join(" ").trim();
    setValue(next);
  }, [entry.location, entry.description, entry.looking]);

  if (editing) {
    return (
      <input
        autoFocus
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => { setEditing(false); onSave(value); }}
        onKeyDown={(e) => {
          if (e.key === "Enter") { setEditing(false); onSave(value); }
          if (e.key === "Escape") { setEditing(false); setValue(defaultValue); }
        }}
        onClick={(e) => e.stopPropagation()}
        className="w-full text-sm border border-primary/50 rounded px-2 py-0.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary/60"
      />
    );
  }
  return (
    <button
      className="w-full text-left text-sm hover:bg-primary/5 rounded px-1 py-0.5 transition-colors min-h-[1.5rem]"
      onClick={(e) => { e.stopPropagation(); setEditing(true); }}
      title="Click to edit description"
    >
      {value || <span className="text-muted-foreground/40 italic">Click to add description…</span>}
    </button>
  );
}

// ── Editable photo number cell ────────────────────────────────────────────────
function formatPhotoName(value: string | null | undefined, prefix: string | null | undefined, pad: number | null | undefined): string | null {
  if (!value) return null;
  const p = prefix ?? "";
  const w = pad ?? 3;
  const num = parseInt(value, 10);
  if (!isNaN(num)) return `${p}${String(num).padStart(w, "0")}`;
  return p ? `${p}${value}` : value;
}

function EditablePhotoNumber({
  value, prefix, pad, onSave,
}: {
  value: string | null | undefined;
  prefix?: string | null;
  pad?: number | null;
  onSave: (v: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? "");
  useEffect(() => { setDraft(value ?? ""); }, [value]);

  const formatted = formatPhotoName(value, prefix, pad);

  if (editing) {
    return (
      <input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => { setEditing(false); if (draft !== (value ?? "")) onSave(draft); }}
        onKeyDown={(e) => {
          if (e.key === "Enter") { setEditing(false); if (draft !== (value ?? "")) onSave(draft); }
          if (e.key === "Escape") { setEditing(false); setDraft(value ?? ""); }
        }}
        onClick={(e) => e.stopPropagation()}
        className="w-20 text-xs font-mono border border-primary/50 rounded px-1 py-0.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary/60"
        placeholder="Photo #"
      />
    );
  }
  return (
    <button
      className="group flex flex-col items-start gap-0 text-left"
      onClick={(e) => { e.stopPropagation(); setEditing(true); }}
      title={formatted ? `${formatted} — click to edit` : "Click to set photo number"}
    >
      {formatted
        ? <span className="text-xs font-mono font-medium text-foreground leading-tight">{formatted}</span>
        : <span className="text-xs font-mono text-muted-foreground/40">—</span>
      }
      {formatted && prefix && (
        <span className="text-[9px] font-mono text-muted-foreground/50 leading-tight">#{value}</span>
      )}
      <Pencil className="h-2.5 w-2.5 opacity-0 group-hover:opacity-50 transition-opacity flex-shrink-0 absolute hidden" />
    </button>
  );
}

// ── Editable DSO cell ─────────────────────────────────────────────────────────
function EditableDso({ value, onSave }: { value: number | null | undefined; onSave: (v: number | null) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value != null ? String(value) : "");
  useEffect(() => { setDraft(value != null ? String(value) : ""); }, [value]);

  const commit = () => {
    setEditing(false);
    const trimmed = draft.trim();
    const num = trimmed === "" ? null : Number(trimmed);
    if (num !== null && isNaN(num)) { setDraft(value != null ? String(value) : ""); return; }
    if (num !== (value ?? null)) onSave(num);
  };

  if (editing) {
    return (
      <input
        autoFocus
        type="number"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); commit(); }
          if (e.key === "Escape") { setEditing(false); setDraft(value != null ? String(value) : ""); }
        }}
        onClick={(e) => e.stopPropagation()}
        className="w-14 text-xs font-mono border border-primary/50 rounded px-1 py-0.5 bg-background focus:outline-none focus:ring-1 focus:ring-primary/60"
        placeholder="DSO"
      />
    );
  }
  return (
    <button
      className="group flex items-center gap-0.5 text-sm font-mono w-full justify-center hover:bg-muted/40 rounded px-1 py-0.5 transition-colors"
      onClick={(e) => { e.stopPropagation(); setEditing(true); }}
      title="Click to edit DSO"
    >
      {value != null ? (
        <>
          <span>{value}</span>
          <Pencil className="h-2.5 w-2.5 opacity-0 group-hover:opacity-50 transition-opacity flex-shrink-0" />
        </>
      ) : (
        <span className="text-muted-foreground/30">—</span>
      )}
    </button>
  );
}

type SortCol = "dso" | "category";

// ─────────────────────────────────────────────────────────────────────────────
// Inline editable category cell — defect entries only, with combobox + DSO auto-fill
// ─────────────────────────────────────────────────────────────────────────────
function InlineCategoryCell({
  value,
  defectCategoryDefaults,
  onSave,
}: {
  value: string | null;
  defectCategoryDefaults: Map<string, number>;
  onSave: (category: string, defaultDso: number | undefined) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? "");

  useEffect(() => { setDraft(value ?? ""); }, [value]);

  if (!editing) {
    return (
      <button
        onClick={(e) => { e.stopPropagation(); setEditing(true); }}
        className="text-left w-full text-sm font-medium px-1 py-0.5 rounded hover:bg-muted/40 transition-colors min-h-[1.5rem]"
        title="Click to change category"
      >
        {value || <span className="text-muted-foreground/30 font-normal">—</span>}
      </button>
    );
  }

  const commit = () => {
    onSave(draft, defectCategoryDefaults.get(draft));
    setEditing(false);
  };

  return (
    <input
      list="pw-defect-cats"
      value={draft}
      autoFocus
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") { e.preventDefault(); commit(); }
        if (e.key === "Escape") { setDraft(value ?? ""); setEditing(false); }
      }}
      onClick={(e) => e.stopPropagation()}
      className="h-7 w-full rounded-md border border-input bg-background px-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
    />
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Thin DnD wrapper for multi-log flat table rows
// ─────────────────────────────────────────────────────────────────────────────
function SortableFlatRowWrapper({
  entryKey,
  className,
  onClick,
  title,
  children,
}: {
  entryKey: string;
  className?: string;
  onClick?: () => void;
  title?: string;
  children: React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: entryKey });
  return (
    <TableRow
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 10 : 0,
        opacity: isDragging ? 0.8 : 1,
      }}
      className={className}
      onClick={onClick}
      title={title}
    >
      <TableCell className="p-2 w-8 text-muted-foreground/40" onClick={(e) => e.stopPropagation()}>
        <span
          {...attributes}
          {...listeners}
          className="cursor-grab active:cursor-grabbing hover:text-muted-foreground transition-colors block p-0.5 rounded"
          title="Drag to reorder"
        >
          <GripVertical className="h-4 w-4" />
        </span>
      </TableCell>
      {children}
    </TableRow>
  );
}

function FlatEntriesTable({
  activeLogs,
  pendingAssign,
  onAssigned,
  maxFileSizeMB,
}: {
  activeLogs: any[];
  pendingAssign: StagedPhoto | null;
  onAssigned: (entryId: number) => void;
  maxFileSizeMB: number | null;
}) {
  const queryClient = useQueryClient();
  const updateEntry = useUpdatePhotoEntry();
  const deleteEntry = useDeletePhotoEntry();

  const [entriesByLog, setEntriesByLog] = useState<Record<number, any[]>>({});
  const [sizeMap, setSizeMap] = useState<Record<string, number>>({});
  const [resizingAll, setResizingAll] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [deletingSelected, setDeletingSelected] = useState(false);
  const updateLog = useUpdatePhotoLog();
  const deleteLog = useDeletePhotoLog();
  const [confirmLogAction, setConfirmLogAction] = useState<{ log: any; action: "archive" | "delete" } | null>(null);
  const [isActingLog, setIsActingLog] = useState(false);

  const handleSizeLoaded = useCallback((logId: number, entryId: number, size: number) => {
    setSizeMap((prev) => {
      const key = `${logId}-${entryId}`;
      if (prev[key] === size) return prev;
      return { ...prev, [key]: size };
    });
  }, []);
  const reorderEntries = useReorderPhotoEntries();
  const [localOrder, setLocalOrder] = useState<string[] | null>(null);
  const flatSensors = useSensors(useSensor(PointerSensor));

  const [sortCol, setSortCol] = useState<SortCol>("dso");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [filterCategory, setFilterCategory] = useState("");
  const [entryTypeFilter, setEntryTypeFilter] = useState<"all" | "inventory" | "defect">("all");
  const [filterLogId, setFilterLogId] = useState<number | null>(null);
  const handleEntries = useCallback((logId: number, entries: any[]) => {
    setEntriesByLog((prev) => {
      if (prev[logId] === entries) return prev;
      return { ...prev, [logId]: entries };
    });
  }, []);

  const handleLogActionConfirm = () => {
    if (!confirmLogAction) return;
    const { log, action } = confirmLogAction;
    setIsActingLog(true);
    if (action === "archive") {
      updateLog.mutate(
        { id: log.id, data: { archived: true } },
        {
          onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: getListPhotoLogsQueryKey() });
            setConfirmLogAction(null);
          },
          onSettled: () => setIsActingLog(false),
        }
      );
    } else {
      deleteLog.mutate(
        { id: log.id },
        {
          onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: getListPhotoLogsQueryKey() });
            setConfirmLogAction(null);
          },
          onSettled: () => setIsActingLog(false),
        }
      );
    }
  };

  const toggleSort = (col: SortCol) => {
    setLocalOrder(null);
    if (sortCol === col) setSortDir((d) => d === "asc" ? "desc" : "asc");
    else { setSortCol(col); setSortDir("asc"); }
  };

  const allEntries = useMemo(() => {
    const flat = activeLogs.flatMap((log) =>
      (entriesByLog[log.id] ?? []).flatMap((e) => {
        const withLog = { ...e, _log: log };
        const start = parseInt(e.photoNumber ?? "", 10);
        const end = parseInt(e.photoEndNumber ?? "", 10);
        if (!isNaN(start) && !isNaN(end) && end > start) {
          return Array.from({ length: end - start + 1 }, (_, i) => ({
            ...withLog,
            photoNumber: String(start + i),
            _expandKey: `${log.id}-${e.id}-${i}`,
          }));
        }
        return [withLog];
      })
    );

    // When multiple logs are merged for the same structure, suppress blank rows
    // that have a counterpart with the same description/type already populated.
    let result = flat;
    if (activeLogs.length > 1) {
      // Build a set of description keys that have at least one populated (photoUrl) row
      const populatedKeys = new Set<string>();
      for (const e of flat) {
        const desc = (e.description ?? "").trim().toLowerCase();
        if (desc && e.photoUrl) {
          populatedKeys.add(`${e.entryType ?? "inventory"}:${desc}`);
        }
      }
      // Remove blank rows whose description key is covered by a populated row
      if (populatedKeys.size > 0) {
        result = flat.filter((e) => {
          if (e.photoUrl) return true; // always keep populated rows
          const desc = (e.description ?? "").trim().toLowerCase();
          if (!desc) return true; // keep rows with no description (can't deduplicate)
          return !populatedKeys.has(`${e.entryType ?? "inventory"}:${desc}`);
        });
      }
    }

    if (filterLogId != null) {
      result = result.filter((e) => e._log.id === filterLogId);
    }
    if (entryTypeFilter !== "all") {
      result = result.filter((e) => (e.entryType ?? "inventory") === entryTypeFilter);
    }
    if (filterCategory.trim()) {
      const q = filterCategory.toLowerCase();
      result = result.filter((e) => (e.category || "").toLowerCase().includes(q));
    }
    result.sort((a, b) => {
      let cmp = 0;
      if (sortCol === "dso") {
        const av = (a.dso != null && a.dso > 0) ? a.dso : Infinity;
        const bv = (b.dso != null && b.dso > 0) ? b.dso : Infinity;
        cmp = av - bv;
      } else {
        cmp = (a.category || "").localeCompare(b.category || "");
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return result;
  }, [activeLogs, entriesByLog, sortCol, sortDir, filterCategory, entryTypeFilter, filterLogId]);

  const getEntryKey = (e: any): string => (e as any)._expandKey ?? `${e._log.id}-${e.id}`;

  const displayEntries = useMemo(() => {
    if (!localOrder) return allEntries;
    const keyMap = new Map(allEntries.map((e) => [getEntryKey(e), e]));
    const ordered = localOrder.map((k) => keyMap.get(k)).filter((e): e is any => e != null);
    const remaining = allEntries.filter((e) => !localOrder.includes(getEntryKey(e)));
    return [...ordered, ...remaining];
  }, [allEntries, localOrder]);

  const handleMultiDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const currentKeys = displayEntries.map(getEntryKey);
    const oldIdx = currentKeys.indexOf(String(active.id));
    const newIdx = currentKeys.indexOf(String(over.id));
    if (oldIdx === -1 || newIdx === -1) return;
    const newOrder = arrayMove(currentKeys, oldIdx, newIdx);
    setLocalOrder(newOrder);
    // Persist per-log: for each log, find its entries in the new order and update sortOrder
    const keyToEntry = new Map(displayEntries.map((e) => [getEntryKey(e), e]));
    for (const log of activeLogs) {
      const logId: number = log.id;
      const seen = new Set<number>();
      const logEntriesInOrder = newOrder
        .map((k) => keyToEntry.get(k))
        .filter((e): e is any => e != null && e._log.id === logId && !seen.has(e.id) && seen.add(e.id) !== undefined);
      if (logEntriesInOrder.length === 0) continue;
      const origSeen = new Set<number>();
      const origIds = displayEntries
        .filter((e) => e._log.id === logId && !origSeen.has(e.id) && origSeen.add(e.id) !== undefined)
        .map((e) => e.id).join(",");
      const newIds = logEntriesInOrder.map((e) => e.id).join(",");
      if (origIds === newIds) continue;
      reorderEntries.mutate(
        { logId, data: { entries: logEntriesInOrder.map((e, i) => ({ id: e.id, sortOrder: i })) } },
        { onSuccess: () => queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(logId) }) }
      );
    }
  };

  // Tab counts (from raw flat list before type/category filtering)
  const tabCounts = useMemo(() => {
    const flat = activeLogs.flatMap((log) => entriesByLog[log.id] ?? []);
    return {
      all: flat.length,
      inventory: flat.filter((e) => (e.entryType ?? "inventory") === "inventory").length,
      defect: flat.filter((e) => (e.entryType ?? "inventory") === "defect").length,
    };
  }, [activeLogs, entriesByLog]);

  // ── Report generation ──
  const [reportProgress, setReportProgress] = useState<{ done: number; total: number } | null>(null);

  const handleGenerateReport = useCallback(async () => {
    const withPhotos = allEntries.filter((e) => e.photoUrl);
    if (withPhotos.length === 0) return;
    const firstLog = activeLogs[0];
    const meta = {
      inspector: firstLog?.team ?? null,
      structureId: firstLog?.structureId ?? null,
      date: firstLog?.date
        ? format(new Date(firstLog.date + "T00:00:00"), "MM/dd/yyyy")
        : null,
      state: firstLog?.state ?? null,
      title: firstLog?.title ?? null,
    };
    setReportProgress({ done: 0, total: withPhotos.length });
    try {
      await generatePhotoReport(withPhotos, meta, (done, total) =>
        setReportProgress({ done, total })
      );
    } finally {
      setReportProgress(null);
    }
  }, [allEntries, activeLogs]);

  const handleExportXlsx = useCallback(() => {
    const rows = allEntries.map((e) => {
      const sizeBytes = e.photoUrl ? (sizeMap[`${e._log.id}-${e.id}`] ?? null) : null;
      return {
        "Log ID": e._log.id,
        "Log Title": e._log.title ?? "",
        "Inspector (Team)": e._log.team ?? "",
        "State": e._log.state ?? "",
        "Structure ID": e._log.structureId ?? "",
        "Date": e._log.date ?? "",
        "Entry ID": e.id,
        "Sort Order": e.sortOrder ?? "",
        "Entry Type": e.entryType ?? "",
        "DSO": e.dso ?? "",
        "Category": e.category ?? "",
        "Description": e.description ?? "",
        "Photo # (Start)": e.photoNumber ?? "",
        "Photo # (End)": e.photoEndNumber ?? "",
        "Looking": e.looking ?? "",
        "Location": e.location ?? "",
        "Is Required": e.isRequired ? "Yes" : "No",
        "FUA": e.fua ? "Yes" : "No",
        "File Name": formatPhotoName(e.photoNumber, e._log?.photoPrefix, e._log?.photoPad) ?? "",
        "Photo URL": e.photoUrl ?? "",
        "File Size (bytes)": sizeBytes ?? "",
        "File Size (MB)": sizeBytes != null ? Math.round((sizeBytes / (1024 * 1024)) * 1000) / 1000 : "",
        "Created At": e.createdAt ?? "",
        "Updated At": e.updatedAt ?? "",
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Entries");
    const structureId = activeLogs[0]?.structureId ?? "export";
    XLSX.writeFile(wb, `${structureId}-entries.xlsx`);
  }, [allEntries, sizeMap, activeLogs]);

  // ── OneDrive Export ────────────────────────────────────────────────────────
  type OneDriveState =
    | { phase: "idle" }
    | { phase: "configure" }
    | { phase: "signin" }
    | { phase: "exporting"; done: number; total: number; currentFile: string }
    | { phase: "done"; uploaded: number; failed: number; folderUrl: string | null }
    | { phase: "error"; message: string };
  const [onedriveState, setOnedriveState] = useState<OneDriveState>({ phase: "idle" });
  const [msAccount, setMsAccount] = useState<AccountInfo | null>(null);
  const [msSigningIn, setMsSigningIn] = useState(false);
  const [onedriveFolder, setOnedriveFolder] = useState<string>(
    () => localStorage.getItem("onedrive_root_folder") ?? "Bridge Monkey"
  );

  // Call initMsAuth on mount so it can process any pending iOS redirect result.
  // Do NOT restore cached accounts into state — users must sign in each time.
  useEffect(() => {
    initMsAuth().then((account) => {
      // Only capture an account if it came from a fresh iOS redirect result
      // (handleRedirectPromise returned something). We infer this by checking
      // whether the page still has an OAuth hash fragment.
      const hasRedirectHash = /[?&]code=|[?&]state=/.test(window.location.search) ||
        window.location.hash.includes("code=");
      if (account && hasRedirectHash) setMsAccount(account);
    }).catch(() => {});
  }, []);

  const handleExportToOneDrive = useCallback(async (msAccessToken?: string, rootFolder?: string) => {
    // Collect unique assigned photos (entries where photoUrl is an object path)
    const seen = new Set<string>();
    const photoItems: { objectPath: string; filename: string; contentType: string }[] = [];
    for (const e of allEntries) {
      const op = e.photoUrl;
      if (!op?.startsWith("/objects/") || seen.has(op)) continue;
      seen.add(op);
      photoItems.push({
        objectPath: op,
        filename: formatPhotoName(e.photoNumber, e._log?.photoPrefix, e._log?.photoPad) ?? `photo-${e.id}.jpg`,
        contentType: "image/jpeg",
      });
    }

    // Generate Excel as base64 (same rows as handleExportXlsx)
    const rows = allEntries.map((e) => {
      const sizeBytes = e.photoUrl ? (sizeMap[`${e._log.id}-${e.id}`] ?? null) : null;
      return {
        "Log ID": e._log.id,
        "Log Title": e._log.title ?? "",
        "Inspector (Team)": e._log.team ?? "",
        "State": e._log.state ?? "",
        "Structure ID": e._log.structureId ?? "",
        "Date": e._log.date ?? "",
        "Entry ID": e.id,
        "Sort Order": e.sortOrder ?? "",
        "DSO": e.dso ?? "",
        "Category": e.category ?? "",
        "Description": e.description ?? "",
        "Photo # (Start)": e.photoNumber ?? "",
        "Photo # (End)": e.photoEndNumber ?? "",
        "Looking": e.looking ?? "",
        "Location": e.location ?? "",
        "Is Required": e.isRequired ? "Yes" : "No",
        "FUA": e.fua ? "Yes" : "No",
        "File Name": formatPhotoName(e.photoNumber, e._log?.photoPrefix, e._log?.photoPad) ?? "",
        "Photo URL": e.photoUrl ?? "",
        "File Size (bytes)": sizeBytes ?? "",
        "File Size (MB)": sizeBytes != null ? Math.round((sizeBytes / (1024 * 1024)) * 1000) / 1000 : "",
        "Created At": e.createdAt ?? "",
        "Updated At": e.updatedAt ?? "",
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Entries");
    const sid = activeLogs[0]?.structureId ?? "export";
    const excelBase64: string = XLSX.write(wb, { type: "base64", bookType: "xlsx" });
    const excelFilename = `${sid}-entries.xlsx`;

    const date = activeLogs[0]?.date ?? new Date().toISOString().split("T")[0];
    const folderName = `${sid}-${date}`;

    setOnedriveState({ phase: "exporting", done: 0, total: photoItems.length + 1, currentFile: "" });

    try {
      const res = await fetch("/api/onedrive/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(msAccessToken ? { msAccessToken } : {}),
          ...(rootFolder ? { rootFolder } : {}),
          folderName,
          photos: photoItems,
          excel: { base64: excelBase64, filename: excelFilename },
        }),
      });

      if (!res.ok || !res.body) {
        throw new Error(`Server error: ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const ev = JSON.parse(line.slice(6)) as Record<string, unknown>;
            if (ev.type === "progress" || ev.type === "file-error") {
              setOnedriveState({
                phase: "exporting",
                done: ev.done as number,
                total: ev.total as number,
                currentFile: ev.filename as string,
              });
            } else if (ev.type === "done") {
              setOnedriveState({
                phase: "done",
                uploaded: ev.uploaded as number,
                failed: ev.failed as number,
                folderUrl: (ev.folderUrl as string | null) ?? null,
              });
            } else if (ev.type === "fatal") {
              setOnedriveState({ phase: "error", message: ev.error as string });
            }
          } catch {
            // ignore malformed SSE lines
          }
        }
      }
    } catch (e) {
      setOnedriveState({ phase: "error", message: String(e) });
    }
  }, [allEntries, activeLogs, sizeMap]);

  const handleRowClick = useCallback((entry: any) => {
    if (!pendingAssign?.objectPath) return;
    updateEntry.mutate(
      { logId: entry._log.id, id: entry.id, data: { photoUrl: pendingAssign.objectPath } },
      {
        onSuccess: () => {
          queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(entry._log.id) });
          onAssigned(entry.id);
        },
      }
    );
  }, [pendingAssign, updateEntry, queryClient, onAssigned]);

  const handleSaveDescription = useCallback((entry: any, value: string) => {
    updateEntry.mutate(
      { logId: entry._log.id, id: entry.id, data: { description: value } },
      { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(entry._log.id) }); } }
    );
  }, [updateEntry, queryClient]);

  const handleSavePhotoNumber = useCallback((entry: any, value: string) => {
    updateEntry.mutate(
      { logId: entry._log.id, id: entry.id, data: { photoNumber: value } },
      { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(entry._log.id) }); } }
    );
  }, [updateEntry, queryClient]);

  const handleSaveDso = useCallback((entry: any, value: number | null) => {
    updateEntry.mutate(
      { logId: entry._log.id, id: entry.id, data: { dso: value } },
      { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(entry._log.id) }); } }
    );
  }, [updateEntry, queryClient]);

  const [autoDsoRunning, setAutoDsoRunning] = useState(false);

  const handleAutoDso = useCallback(async () => {
    setAutoDsoRunning(true);
    try {
      const invEntries = [...allEntries]
        .filter((e) => (e.entryType ?? "inventory") === "inventory")
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
      const defEntries = [...allEntries]
        .filter((e) => e.entryType === "defect")
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
      const toUpdate = [
        ...invEntries.map((e, i) => ({ entry: e, dso: i + 1 })),
        ...defEntries.map((e, i) => ({ entry: e, dso: i + 1 })),
      ];
      await Promise.all(
        toUpdate.map(({ entry, dso }) =>
          updateEntry.mutateAsync({ logId: entry._log.id, id: entry.id, data: { dso } })
        )
      );
      const logIds = new Set(allEntries.map((e) => e._log.id));
      for (const logId of logIds) {
        queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(logId) });
      }
    } finally {
      setAutoDsoRunning(false);
    }
  }, [allEntries, updateEntry, queryClient]);

  const handleClearPhoto = useCallback((entry: any) => {
    updateEntry.mutate(
      { logId: entry._log.id, id: entry.id, data: { photoUrl: null } },
      { onSuccess: () => { queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(entry._log.id) }); } }
    );
  }, [updateEntry, queryClient]);

  const defectCategoryDefaults = useMemo(() => {
    const map = new Map<string, number>();
    for (const log of activeLogs) {
      const state = log.state;
      if (!state) continue;
      for (const e of getTemplateEntries(state)) {
        if ((e.entryType ?? "inventory") === "defect" && e.category && e.sortOrder != null) {
          if (!map.has(e.category)) map.set(e.category, e.sortOrder);
        }
      }
    }
    return map;
  }, [activeLogs]);

  const fuaLabel = useMemo(() => {
    if (activeLogs.length === 0) return "FUA?";
    const state = activeLogs[0].state;
    if (!state) return "FUA?";
    return getTemplateList().find((t) => t.id === state)?.fuaLabel ?? "FUA?";
  }, [activeLogs]);

  // ── Photo Log Export (DSO-filtered, Photo Log format) ─────────────────────
  const dsoEntries = useMemo(
    () => allEntries.filter((e) => e.dso != null),
    [allEntries]
  );

  const handleExportPhotoLogXlsx = useCallback(() => {
    const sid = activeLogs[0]?.structureId ?? "export";
    exportStructurePhotoLogToXlsx(activeLogs, dsoEntries, sid);
  }, [activeLogs, dsoEntries]);

  const handleExportPhotoLogPDF = useCallback(() => {
    const sid = activeLogs[0]?.structureId ?? "export";
    exportStructurePhotoLogToPDF(activeLogs, dsoEntries, sid, { fuaLabel });
  }, [activeLogs, dsoEntries, fuaLabel]);

  const handleExportPhotoLogWord = useCallback(async () => {
    const log = activeLogs[0];
    if (!log) return;
    const sid = log.structureId ?? "export";
    const templateId = log.state as string | undefined;
    const tplMeta = getTemplateList().find((t) => t.id === templateId);

    let templateBase64: string | null = null;
    if (tplMeta?.hasWordTemplate && templateId) {
      try {
        const res = await getWordTemplate(templateId);
        templateBase64 = res.base64;
      } catch {
        // fall through to sample template
      }
    }

    const data: WordExportData = {
      title: log.title ?? "",
      structureId: log.structureId ?? "",
      state: log.state ?? "",
      team: log.team ?? "",
      date: log.date ?? "",
      exportDate: new Date().toLocaleDateString(),
      entries: dsoEntries.map((e) => ({
        dso: e.dso?.toString() ?? "",
        entryType: e.entryType === "inventory" ? "Inventory" : "Defect",
        photoNumber: e.photoNumber ?? "",
        photoEndNumber: e.photoEndNumber ?? "",
        photoRange: e.photoNumber
          ? e.photoEndNumber
            ? `${e.photoNumber}–${e.photoEndNumber}`
            : String(e.photoNumber)
          : "",
        category: e.category ?? "",
        description: e.description ?? "",
        looking: e.looking ?? "",
        location: e.location ?? "",
        fua: e.fua === true ? "Yes" : e.fua === false ? "No" : "",
        repairCategory: e.repairCategory ?? "",
        commentStatus: e.commentStatus ?? "",
        reportFlag: e.reportFlag === true ? "Yes" : e.reportFlag === false ? "No" : "",
        logTitle: (e as any)._log?.title ?? log.title ?? "",
        logDate: (e as any)._log?.date ?? log.date ?? "",
      })),
    };

    exportPhotoLogWord(templateBase64, data, `photo-log-${sid}.docx`);
  }, [activeLogs, dsoEntries]);

  const pageSize: number | null = null;
  const page = 1;

  const pagedEntries = useMemo(() => {
    if (pageSize == null) return displayEntries;
    const start = (page - 1) * pageSize;
    return displayEntries.slice(start, start + pageSize);
  }, [displayEntries, page, pageSize]);

  const totalPages = pageSize == null ? 1 : Math.max(1, Math.ceil(displayEntries.length / pageSize));

  const handleDeleteSelected = useCallback(async () => {
    if (selectedKeys.size === 0) return;
    setDeletingSelected(true);
    const toDelete = [...selectedKeys].map((key) => {
      const [logId, id] = key.split("-").map(Number);
      return { logId, id };
    });
    for (const { logId, id } of toDelete) {
      await new Promise<void>((resolve) =>
        deleteEntry.mutate(
          { logId, id },
          {
            onSuccess: () => { queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(logId) }); resolve(); },
            onError: () => resolve(),
          }
        )
      );
    }
    setSelectedKeys(new Set());
    setDeletingSelected(false);
  }, [selectedKeys, deleteEntry, queryClient]);

  const SortIcon = ({ col }: { col: SortCol }) => (
    sortCol === col
      ? <span className="ml-1 text-primary">{sortDir === "asc" ? "↑" : "↓"}</span>
      : <span className="ml-1 text-muted-foreground/40">↕</span>
  );

  const categories = useMemo(() => {
    const cats = new Set<string>();
    for (const log of activeLogs) {
      for (const e of (entriesByLog[log.id] ?? [])) {
        if (e.category) cats.add(e.category);
      }
    }
    return [...cats].sort();
  }, [activeLogs, entriesByLog]);

  const isLoading = activeLogs.some((log) => !entriesByLog[log.id]);

  return (
    <>
    <Card className="flex-1 flex flex-col overflow-hidden shadow-xs border-primary/20">
      {/* Loaders (invisible) */}
      {activeLogs.map((log) => <LogEntryLoader key={log.id} log={log} onEntries={handleEntries} />)}

      {/* Inventory / Defect / All tab bar */}
      <div className="flex items-center border-b bg-muted/10">
        {(["all", "inventory", "defect"] as const).map((tab) => {
          const label = tab === "all" ? "All Photos" : tab === "inventory" ? "Inventory" : "Defects";
          const count = tabCounts[tab];
          const isActive = entryTypeFilter === tab;
          return (
            <button
              key={tab}
              onClick={() => { setEntryTypeFilter(tab); }}
              className={`flex items-center gap-1.5 px-5 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                isActive
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground hover:border-border"
              }`}
            >
              {label}
              <span className={`text-xs rounded-full px-1.5 py-0.5 min-w-[1.25rem] text-center tabular-nums ${
                isActive ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
              }`}>{count}</span>
            </button>
          );
        })}
      </div>

      {/* Filter + sort controls */}
      <div className="flex items-center gap-3 p-3 border-b flex-wrap">
        <span className="text-sm font-semibold pl-1">
          {entryTypeFilter === "all" ? "All Entries" : entryTypeFilter === "inventory" ? "Inventory Photos" : "Defect Photos"}
        </span>
        <div className="flex items-center gap-1.5 ml-2">
          <span className="text-xs text-muted-foreground">Filter:</span>
          <select
            value={filterCategory}
            onChange={(e) => { setFilterCategory(e.target.value); }}
            className="h-7 text-xs border border-border rounded px-2 bg-background focus:outline-none focus:ring-1 focus:ring-primary/50"
          >
            <option value="">All categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          {filterCategory && (
            <button onClick={() => { setFilterCategory(""); }}
              className="text-xs text-muted-foreground hover:text-foreground transition-colors">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-2 ml-auto">
          {/* Generate Report button */}
          {(() => {
            const withPhotos = allEntries.filter((e) => e.photoUrl);
            if (withPhotos.length === 0) return null;
            return (
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1.5 text-xs"
                disabled={!!reportProgress}
                onClick={handleGenerateReport}
              >
                {reportProgress ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Building PDF… {reportProgress.done}/{reportProgress.total}
                  </>
                ) : (
                  <>
                    <FileText className="h-3.5 w-3.5" />
                    Generate Report ({withPhotos.length})
                  </>
                )}
              </Button>
            );
          })()}
          {/* Auto DSO button */}
          {allEntries.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1.5 text-xs"
              onClick={() => void handleAutoDso()}
              disabled={autoDsoRunning}
              title="Number inventory 1, 2, 3… and defects 1, 2, 3… separately by current sort order. You can edit or clear any DSO cell after."
            >
              {autoDsoRunning ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Hash className="h-3.5 w-3.5" />
              )}
              Auto DSO
            </Button>
          )}
          {/* Export to Excel button */}
          {allEntries.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1.5 text-xs"
              onClick={handleExportXlsx}
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Export Excel ({allEntries.length})
            </Button>
          )}
          {/* Photo Log export dropdown */}
          {allEntries.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline" className="h-7 gap-1.5 text-xs">
                  <Download className="h-3.5 w-3.5" />
                  Photo Log
                  <ChevronDown className="h-3 w-3 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onClick={handleExportPhotoLogXlsx}
                  disabled={dsoEntries.length === 0}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 mr-2" />
                  {dsoEntries.length > 0 ? `Photo Log Excel (${dsoEntries.length})` : "Photo Log Excel (no DSO entries)"}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={handleExportPhotoLogPDF}
                  disabled={dsoEntries.length === 0}
                >
                  <FileText className="h-3.5 w-3.5 mr-2" />
                  {dsoEntries.length > 0 ? `Photo Log PDF (${dsoEntries.length})` : "Photo Log PDF (no DSO entries)"}
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => { void handleExportPhotoLogWord(); }}
                  disabled={dsoEntries.length === 0}
                >
                  <FileText className="h-3.5 w-3.5 mr-2" />
                  {dsoEntries.length > 0 ? `Photo Log Word (${dsoEntries.length})` : "Photo Log Word (no DSO entries)"}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {/* Export to OneDrive button */}
          {allEntries.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1.5 text-xs"
              onClick={() => { setOnedriveState({ phase: "configure" }); }}
              disabled={onedriveState.phase === "exporting"}
            >
              {onedriveState.phase === "exporting" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CloudUpload className="h-3.5 w-3.5" />
              )}
              Send to OneDrive
            </Button>
          )}
          {(() => {
            const maxBytes = maxFileSizeMB ? maxFileSizeMB * 1024 * 1024 : null;
            const oversizedEntries = maxBytes
              ? allEntries.filter((e) => {
                  const key = `${e._log.id}-${e.id}`;
                  return e.photoUrl && sizeMap[key] != null && sizeMap[key] > maxBytes;
                })
              : [];
            if (oversizedEntries.length === 0) return null;
            return (
              <Button size="sm" variant="outline"
                className="h-7 gap-1.5 text-xs border-orange-400/60 text-orange-600 hover:bg-orange-50 hover:border-orange-500"
                disabled={resizingAll}
                onClick={async () => {
                  if (!maxBytes) return;
                  setResizingAll(true);
                  for (const entry of oversizedEntries) {
                    try {
                      const { objectPath, fileSize: newSize } = await resizePhoto(
                        { previewUrl: `/api/storage${entry.photoUrl}`, fileSize: sizeMap[`${entry._log.id}-${entry.id}`], fileName: entry.photoName ?? entry.photoUrl.split("/").pop() ?? "photo.jpg" },
                        maxBytes,
                      );
                      await new Promise<void>((resolve) =>
                        updateEntry.mutate(
                          { logId: entry._log.id, id: entry.id, data: { photoUrl: objectPath } },
                          {
                            onSuccess: () => {
                              queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(entry._log.id) });
                              handleSizeLoaded(entry._log.id, entry.id, newSize);
                              resolve();
                            },
                            onError: () => resolve(),
                          },
                        )
                      );
                    } catch { /* leave as-is */ }
                  }
                  setResizingAll(false);
                }}
              >
                {resizingAll
                  ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Resizing…</>
                  : <><Minimize2 className="h-3.5 w-3.5" /> Resize All ({oversizedEntries.length})</>
                }
              </Button>
            );
          })()}
          <span className="text-xs text-muted-foreground">
            {allEntries.length} {allEntries.length === 1 ? "entry" : "entries"}
          </span>
        </div>
        {/* Log filter row — only shown when multiple logs are present */}
        {activeLogs.length > 0 && (
          <div className="flex items-center gap-2 px-3 pb-2 flex-wrap">
            <span className="text-xs text-muted-foreground shrink-0">Inspector:</span>
            {filterLogId != null && (
              <button
                className="text-xs text-muted-foreground hover:text-foreground transition-colors underline"
                onClick={() => { setFilterLogId(null); }}
              >
                All
              </button>
            )}
            {activeLogs.map((log) => {
              const logEntries = entriesByLog[log.id] ?? [];
              const photoCount = logEntries.filter((e) => e.photoUrl).length;
              const label = log.team || log.title || `Log #${log.id}`;
              const isActive = filterLogId === log.id;
              return (
                <span key={log.id} className="inline-flex items-center gap-0.5">
                  <button
                    onClick={() => { setFilterLogId(isActive ? null : log.id); }}
                    className={`inline-flex items-center gap-1 text-xs rounded px-2 py-0.5 border transition-colors ${
                      isActive
                        ? "bg-primary text-primary-foreground border-primary"
                        : "text-primary border-primary/40 hover:bg-primary/10"
                    }`}
                  >
                    {label} ({photoCount})
                  </button>
                  <Link href={`/logs/${log.id}`}
                    className="text-muted-foreground hover:text-primary transition-colors p-0.5"
                    title={`Open log #${log.id}`}>
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                  <button
                    onClick={() => setConfirmLogAction({ log, action: "archive" })}
                    className="text-muted-foreground hover:text-amber-500 transition-colors p-0.5"
                    title={`Archive Log #${log.id}`}
                  >
                    <Archive className="h-3 w-3" />
                  </button>
                  <button
                    onClick={() => setConfirmLogAction({ log, action: "delete" })}
                    className="text-muted-foreground hover:text-destructive transition-colors p-0.5"
                    title={`Delete Log #${log.id}`}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </span>
              );
            })}
          </div>
        )}
      </div>

      {/* Bulk action bar */}
      {selectedKeys.size > 0 && (
        <div className="flex items-center gap-2 px-3 py-2 bg-primary/5 border-b">
          <span className="text-xs font-medium text-primary">{selectedKeys.size} selected</span>
          <Button size="sm" variant="destructive" className="h-6 gap-1 text-xs"
            onClick={handleDeleteSelected} disabled={deletingSelected}>
            {deletingSelected
              ? <><Loader2 className="h-3 w-3 animate-spin" /> Deleting…</>
              : <><Trash2 className="h-3 w-3" /> Delete selected</>}
          </Button>
          <button className="text-xs text-muted-foreground hover:text-foreground transition-colors ml-1"
            onClick={() => setSelectedKeys(new Set())}>
            Deselect all
          </button>
        </div>
      )}

      {/* Table */}
      <div className="flex-1 overflow-auto">
        {activeLogs.length === 1 ? (
          /* ── Single-log view: drag-to-reorder (LogEntries owns its Table) ── */
          <LogEntries log={activeLogs[0]} pendingAssign={pendingAssign} onAssigned={onAssigned} />
        ) : (
        /* ── Multi-log view: flat sorted table ──────────────────────── */
        <>
        {entryTypeFilter === "defect" && (
          <datalist id="pw-defect-cats">
            {Array.from(defectCategoryDefaults.keys()).map((cat) => (
              <option key={cat} value={cat} />
            ))}
          </datalist>
        )}
        <DndContext sensors={flatSensors} collisionDetection={closestCenter} onDragEnd={handleMultiDragEnd}>
        <Table>
          <TableHeader className="bg-card sticky top-0 z-10 shadow-sm">
            <TableRow>
              <TableHead className="w-8 px-2" title="Drag to reorder" />
              <TableHead className="w-8 px-2 text-center">
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 rounded accent-primary cursor-pointer"
                  checked={pagedEntries.length > 0 && pagedEntries.every((en: any) => selectedKeys.has((en as any)._expandKey ?? `${en._log.id}-${en.id}`))}
                  ref={(el) => {
                    if (el) {
                      const pk = pagedEntries.map((en: any) => (en as any)._expandKey ?? `${en._log.id}-${en.id}`);
                      el.indeterminate = pk.some(k => selectedKeys.has(k)) && !pk.every(k => selectedKeys.has(k));
                    }
                  }}
                  onChange={(e) => {
                    const pk = pagedEntries.map((en: any) => (en as any)._expandKey ?? `${en._log.id}-${en.id}`);
                    setSelectedKeys((prev) => {
                      const next = new Set(prev);
                      if (e.target.checked) pk.forEach(k => next.add(k));
                      else pk.forEach(k => next.delete(k));
                      return next;
                    });
                  }}
                />
              </TableHead>
              <TableHead className="w-10 text-center">#</TableHead>
              {entryTypeFilter === "defect" && (
                <TableHead className="w-14 text-center text-xs">{fuaLabel}</TableHead>
              )}
              <TableHead className="w-36">Photo / #</TableHead>
              <TableHead className="w-28 font-mono text-xs" title="Expected filename stem (prefix + zero-padded photo number)">File Name</TableHead>
              <TableHead
                className="w-16 text-center cursor-pointer select-none hover:text-foreground"
                onClick={() => toggleSort("dso")}
                title="Default Sort Order — set in the log editor"
              >
                DSO <SortIcon col="dso" />
              </TableHead>
              <TableHead
                className="w-36 cursor-pointer select-none hover:text-foreground"
                onClick={() => toggleSort("category")}
              >
                Category <SortIcon col="category" />
              </TableHead>
              <TableHead>Description</TableHead>
              <TableHead className="w-28 text-right">File Size</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={entryTypeFilter === "defect" ? 10 : 9} className="text-center py-8 text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin inline mr-2" />Loading entries…
                </TableCell>
              </TableRow>
            ) : allEntries.length === 0 ? (
              <TableRow>
                <TableCell colSpan={entryTypeFilter === "defect" ? 10 : 9} className="text-center py-8 text-muted-foreground italic text-sm">
                  {filterCategory ? `No entries matching "${filterCategory}"` : "No entries found for this structure."}
                </TableCell>
              </TableRow>
            ) : (
              <SortableContext items={pagedEntries.map(getEntryKey)} strategy={verticalListSortingStrategy}>
              {pagedEntries.map((entry, idx) => {
                const key = getEntryKey(entry);
                const isSelected = selectedKeys.has(key);
                const isTarget = !!pendingAssign && !entry.photoUrl;
                return (
                  <SortableFlatRowWrapper
                    key={String(key)}
                    entryKey={key}
                    className={`transition-colors ${isSelected ? "bg-primary/5" : ""} ${isTarget ? "bg-primary/10 hover:bg-primary/20 cursor-pointer ring-1 ring-inset ring-primary/30" : "hover:bg-muted/30"}`}
                    onClick={() => isTarget && handleRowClick(entry)}
                    title={isTarget ? `Assign "${pendingAssign!.fileName}" to this row` : undefined}
                  >
                    <TableCell className="px-2 py-2 w-8 text-center" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        className="h-3.5 w-3.5 rounded accent-primary cursor-pointer"
                        checked={isSelected}
                        onChange={(e) => {
                          setSelectedKeys((prev) => {
                            const next = new Set(prev);
                            e.target.checked ? next.add(key) : next.delete(key);
                            return next;
                          });
                        }}
                      />
                    </TableCell>
                    <TableCell className="p-2 text-center font-mono text-xs text-muted-foreground/60 w-10">{(pageSize != null ? (page - 1) * pageSize : 0) + idx + 1}</TableCell>
                    {entryTypeFilter === "defect" && (
                      <TableCell className="p-2 w-14 text-center" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={!!entry.fua}
                          onChange={(e) => {
                            updateEntry.mutate(
                              { logId: entry._log.id, id: entry.id, data: { fua: e.target.checked } },
                              { onSuccess: () => queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(entry._log.id) }) }
                            );
                          }}
                          className="h-4 w-4 rounded accent-primary cursor-pointer"
                        />
                      </TableCell>
                    )}
                    <TableCell className="p-2 w-36">
                      <div className="flex items-center gap-2">
                        <div className="relative group/photo flex-shrink-0">
                          <PhotoCell entry={entry} logId={entry._log.id} />
                          {entry.photoUrl && (
                            <button
                              className="absolute -top-1.5 -right-1.5 h-4 w-4 rounded-full bg-destructive text-white flex items-center justify-center opacity-0 group-hover/photo:opacity-100 transition-opacity z-10 shadow-sm"
                              onClick={(e) => { e.stopPropagation(); handleClearPhoto(entry); }}
                              title="Clear photo assignment"
                            >
                              <X className="h-2.5 w-2.5" />
                            </button>
                          )}
                        </div>
                        <EditablePhotoNumber
                          value={entry.photoNumber}
                          prefix={entry._log?.photoPrefix}
                          pad={entry._log?.photoPad}
                          onSave={(v) => handleSavePhotoNumber(entry, v)}
                        />
                      </div>
                    </TableCell>
                    <TableCell className="p-2 w-36 font-mono text-xs text-muted-foreground">
                      {entry.photoName ?? formatPhotoName(entry.photoNumber, entry._log?.photoPrefix, entry._log?.photoPad) ?? "—"}
                    </TableCell>
                    <TableCell className="p-2 text-center">
                      <EditableDso
                        value={entry.dso}
                        onSave={(v) => handleSaveDso(entry, v)}
                      />
                    </TableCell>
                    <TableCell className="p-2 text-sm font-medium">
                      <InlineCategoryCell
                        value={entry.category}
                        defectCategoryDefaults={defectCategoryDefaults}
                        onSave={(cat, dso) => {
                          const data: any = { category: cat || undefined };
                          if (dso != null && entryTypeFilter === "defect") data.dso = dso;
                          updateEntry.mutate(
                            { logId: entry._log.id, id: entry.id, data },
                            { onSuccess: () => queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(entry._log.id) }) }
                          );
                        }}
                      />
                    </TableCell>
                    <TableCell className="p-2">
                      <EditableDescription
                        entry={entry}
                        onSave={(val) => handleSaveDescription(entry, val)}
                      />
                    </TableCell>
                    <TableCell className="p-2 text-right">
                      <FileSizeCell
                        photoUrl={entry.photoUrl}
                        isTarget={isTarget}
                        maxFileSizeMB={maxFileSizeMB}
                        logId={entry._log.id}
                        entryId={entry.id}
                        onSizeLoaded={(size) => handleSizeLoaded(entry._log.id, entry.id, size)}
                      />
                    </TableCell>
                  </SortableFlatRowWrapper>
                );
              })}
              </SortableContext>
            )}
          </TableBody>
        </Table>
        </DndContext>
        </>
        )}
      </div>

      {/* Entry count footer */}
      {allEntries.length > 0 && (
        <div className="flex items-center px-3 py-2 border-t bg-muted/10 flex-shrink-0">
          <span className="text-xs text-muted-foreground">
            {`${allEntries.length} ${allEntries.length === 1 ? "entry" : "entries"}`}
          </span>
        </div>
      )}
      {/* ── Archive / Delete log confirmation dialog ──────────────────────── */}
      <Dialog
        open={confirmLogAction !== null}
        onOpenChange={(open) => { if (!open && !isActingLog) setConfirmLogAction(null); }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {confirmLogAction?.action === "delete"
                ? <><Trash2 className="h-4 w-4 text-destructive" /> Delete Log #{confirmLogAction.log.id}?</>
                : <><Archive className="h-4 w-4" /> Archive Log #{confirmLogAction?.log.id}?</>}
            </DialogTitle>
            <DialogDescription>
              {confirmLogAction?.action === "delete" ? (
                <span className="text-destructive font-medium">
                  This permanently deletes the log and all its entries. This cannot be undone.
                </span>
              ) : (
                <>
                  The log will be hidden from Photos Working and the dashboard.
                  It can be restored at any time from the <strong>Archive</strong> page.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => setConfirmLogAction(null)}
              disabled={isActingLog}
            >
              Cancel
            </Button>
            <Button
              variant={confirmLogAction?.action === "delete" ? "destructive" : "default"}
              onClick={handleLogActionConfirm}
              disabled={isActingLog}
            >
              {isActingLog
                ? <><Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />{confirmLogAction?.action === "delete" ? "Deleting…" : "Archiving…"}</>
                : confirmLogAction?.action === "delete" ? "Delete log" : "Archive log"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>

    {/* OneDrive export progress / result dialog */}
    <Dialog
      open={onedriveState.phase !== "idle"}
      onOpenChange={(open) => {
        if (!open && onedriveState.phase !== "exporting") {
          setOnedriveState({ phase: "idle" });
          if (msAccount) {
            msSignOut(msAccount).catch(() => {});
            setMsAccount(null);
          }
        }
      }}
    >
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CloudUpload className="h-4 w-4" />
            Export to OneDrive
          </DialogTitle>
        </DialogHeader>

        {onedriveState.phase === "configure" && (() => {
          const sid = activeLogs[0]?.structureId ?? "export";
          const date = activeLogs[0]?.date ?? new Date().toISOString().split("T")[0];
          const subfolder = `${sid}-${date}`;
          return (
            <div className="space-y-4 py-1">
              <div className="space-y-2">
                <label className="text-xs font-medium text-foreground">OneDrive folder</label>
                <input
                  type="text"
                  value={onedriveFolder}
                  onChange={(e) => setOnedriveFolder(e.target.value)}
                  className="w-full h-8 text-sm border border-border rounded px-2 bg-background focus:outline-none focus:ring-1 focus:ring-primary/50"
                  placeholder="Bridge Monkey"
                  autoFocus
                />
                <p className="text-xs text-muted-foreground font-mono break-all">
                  {onedriveFolder.trim() || "Bridge Monkey"} / {subfolder} / …
                </p>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" onClick={() => setOnedriveState({ phase: "idle" })}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    const folder = onedriveFolder.trim() || "Bridge Monkey";
                    setOnedriveFolder(folder);
                    localStorage.setItem("onedrive_root_folder", folder);
                    void handleExportToOneDrive(undefined, folder);
                  }}
                >
                  <CloudUpload className="h-3.5 w-3.5 mr-1.5" />
                  Upload
                </Button>
              </div>
            </div>
          );
        })()}

        {onedriveState.phase === "signin" && (
          <div className="space-y-4 py-1">
            {msAccount ? (
              /* Already signed in — show account + confirm */
              <div className="space-y-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-blue-100 flex items-center justify-center text-blue-700 font-semibold text-sm flex-shrink-0 select-none">
                    {(msAccount.name ?? msAccount.username).charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium leading-tight truncate">
                      {msAccount.name ?? msAccount.username}
                    </p>
                    <p className="text-xs text-muted-foreground leading-tight truncate">
                      {msAccount.username}
                    </p>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  {allEntries.filter((e) => e.photoUrl?.startsWith("/objects/")).length} photos + 1 Excel sheet will be uploaded to your OneDrive under <span className="font-medium">Bridge Monkey/</span>
                </p>
                <button
                  className="text-xs text-muted-foreground hover:underline"
                  onClick={async () => {
                    try { await msSignOut(msAccount); } catch { /* ignore */ }
                    setMsAccount(null);
                  }}
                >
                  Use a different account
                </button>
              </div>
            ) : (
              /* Not signed in — show sign-in prompt */
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  Sign in with your personal or work Microsoft account. Files will be uploaded to your own OneDrive under <span className="font-medium">Bridge Monkey/</span>
                </p>
                <button
                  disabled={msSigningIn}
                  className="w-full flex items-center justify-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-white bg-[#0078d4] hover:bg-[#106ebe] disabled:opacity-60 transition-colors"
                  onClick={async () => {
                    setMsSigningIn(true);
                    try {
                      const account = await msSignIn();
                      setMsAccount(account);
                    } catch (e) {
                      const msg = String(e);
                      // Ignore intentional user-cancelled popup
                      if (!msg.includes("user_cancelled") && !msg.includes("BrowserAuthError")) {
                        setOnedriveState({ phase: "error", message: msg });
                      }
                    } finally {
                      setMsSigningIn(false);
                    }
                  }}
                >
                  {msSigningIn ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    /* Inline Microsoft "4-square" logo */
                    <svg width="16" height="16" viewBox="0 0 21 21" fill="none" aria-hidden="true">
                      <rect x="1" y="1" width="9" height="9" fill="#f25022"/>
                      <rect x="11" y="1" width="9" height="9" fill="#7fba00"/>
                      <rect x="1" y="11" width="9" height="9" fill="#00a4ef"/>
                      <rect x="11" y="11" width="9" height="9" fill="#ffb900"/>
                    </svg>
                  )}
                  {msSigningIn ? "Opening sign-in…" : "Sign in with Microsoft"}
                </button>
              </div>
            )}
          </div>
        )}

        {onedriveState.phase === "exporting" && (
          <div className="space-y-3 py-2">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin flex-shrink-0" />
              <span className="truncate">
                {onedriveState.currentFile ? onedriveState.currentFile : "Starting…"}
              </span>
            </div>
            <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
              <div
                className="bg-primary h-2 rounded-full transition-all duration-300"
                style={{ width: onedriveState.total > 0 ? `${Math.round((onedriveState.done / onedriveState.total) * 100)}%` : "0%" }}
              />
            </div>
            <p className="text-xs text-muted-foreground text-right">
              {onedriveState.done} / {onedriveState.total} files
            </p>
          </div>
        )}

        {onedriveState.phase === "done" && (
          <div className="space-y-3 py-2">
            <div className="flex items-center gap-2 text-sm text-green-600">
              <Check className="h-4 w-4" />
              <span>
                {onedriveState.uploaded} file{onedriveState.uploaded !== 1 ? "s" : ""} uploaded
                {onedriveState.failed > 0 && (
                  <span className="text-amber-600 ml-1">
                    ({onedriveState.failed} failed)
                  </span>
                )}
              </span>
            </div>
            {onedriveState.folderUrl && (
              <a
                href={onedriveState.folderUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-sm text-primary hover:underline"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open folder in OneDrive
              </a>
            )}
          </div>
        )}

        {onedriveState.phase === "error" && (
          <div className="space-y-2 py-2">
            <div className="flex items-start gap-2 text-sm text-destructive">
              <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
              <span className="break-all">{onedriveState.message}</span>
            </div>
          </div>
        )}

        <DialogFooter className="gap-2">
          {onedriveState.phase !== "exporting" && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setOnedriveState({ phase: "idle" })}
            >
              Close
            </Button>
          )}
          {onedriveState.phase === "signin" && msAccount && (
            <Button
              size="sm"
              onClick={async () => {
                try {
                  const token = await msGetToken(msAccount);
                  void handleExportToOneDrive(token);
                } catch (e) {
                  setOnedriveState({ phase: "error", message: String(e) });
                }
              }}
            >
              <CloudUpload className="h-3.5 w-3.5 mr-1.5" />
              Export files
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main page
// ─────────────────────────────────────────────────────────────────────────────
export default function PhotosWorking() {
  const queryClient = useQueryClient();
  const { data: allLogs, isLoading: logsLoading } = useListPhotoLogs();
  const [, params] = useRoute("/photos/:structureId");
  const structureId = params?.structureId ? decodeURIComponent(params.structureId) : "";

  const [selectedLogIds, setSelectedLogIds] = useState<Set<number>>(new Set());

  const updateEntry = useUpdatePhotoEntry();
  const createEntry = useCreatePhotoEntry();

  const [staged, setStaged] = useState<StagedPhoto[]>([]);
  const [pendingAssign, setPendingAssign] = useState<StagedPhoto | null>(null);
  const [showHidden, setShowHidden] = useState(false);
  const [cropTarget, setCropTarget] = useState<StagedPhoto | null>(null);
  const [stampingProgress, setStampingProgress] = useState<{ done: number; total: number } | null>(null);
  const [stampConfirm, setStampConfirm] = useState<{ targets: StagedPhoto[]; filenamePhotos: StagedPhoto[] } | null>(null);
  const [downloadingAll, setDownloadingAll] = useState(false);
  const [requirements, setRequirements] = useState<PhotoRequirements>(() =>
    loadLastRequirements() ?? { aspectRatio: null, maxSizeMB: null, stampRequired: false }
  );
  const [resizingIds, setResizingIds] = useState<Set<string>>(new Set());
  const [correcting, setCorrecting] = useState<{ phase: string; done: number; total: number } | null>(null);
  const [matchWarning, setMatchWarning] = useState<{ entryNums: string[]; fileNames: string[] } | null>(null);
  const [autoSelecting, setAutoSelecting] = useState(false);

  // Derived for back-compat with the entries grid (resize hints).
  const maxFileSizeMB = requirements.maxSizeMB;

  const activeLogs = allLogs?.filter((l) => selectedLogIds.has(l.id)) ?? [];
  const structureState: string | null = activeLogs[0]?.state ?? null;

  // Child structure IDs pulled in via parentLogId — used to badge the header
  const linkedChildStructureIds = useMemo(() => {
    const result = new Set<string>();
    for (const log of activeLogs) {
      const sid = log.structureId || `__noid_${log.id}`;
      if (sid !== structureId) result.add(sid);
    }
    return result;
  }, [activeLogs, structureId]);

  // Keep a live ref to staged so the sequential Fix-all pipeline reads fresh state.
  const stagedRef = useRef<StagedPhoto[]>(staged);
  useEffect(() => { stagedRef.current = staged; }, [staged]);

  // ── Requirements: prefer last-used; otherwise seed from the template preset ──
  // Wait for server templates to hydrate before seeding so we read real DB
  // requirement fields, not the offline INITIAL_LIST fallback.
  const { data: serverTemplates } = useTemplates();
  const presetAppliedRef = useRef(loadLastRequirements() != null);
  useEffect(() => {
    if (presetAppliedRef.current || !structureState || !serverTemplates) return;
    const preset = getTemplateList().find((t) => t.id === structureState);
    if (!preset) return;
    presetAppliedRef.current = true;
    setRequirements({
      aspectRatio: preset.requiredAspectRatio ?? null,
      maxSizeMB: preset.maxPhotoSizeKb != null ? Math.round((preset.maxPhotoSizeKb / 1024) * 100) / 100 : null,
      stampRequired: preset.dateStampRequired ?? false,
    });
  }, [structureState, serverTemplates]);

  // ── Persist last-used requirements ──
  useEffect(() => { saveLastRequirements(requirements); }, [requirements]);

  // ── Lazy-load natural dimensions for photos missing width/height ──
  useEffect(() => {
    const missing = staged.filter((p) => (p.width == null || p.height == null) && !!p.previewUrl && !p.error);
    if (missing.length === 0) return;
    let cancelled = false;
    missing.forEach((p) => {
      loadImageElement(p.previewUrl)
        .then((img) => {
          if (cancelled) return;
          setStaged((prev) => prev.map((x) =>
            x.id === p.id ? { ...x, width: img.naturalWidth, height: img.naturalHeight } : x));
        })
        .catch(() => {});
    });
    return () => { cancelled = true; };
  }, [staged]);

  // ── Auto-select all logs for this structure (+ any linked child structures) ──
  useEffect(() => {
    if (!allLogs || !structureId) return;
    const structLogs = allLogs.filter((l) => (l.structureId || `__noid_${l.id}`) === structureId);
    const structLogIds = new Set(structLogs.map((l) => l.id));
    // Also pull in logs from child structures (their parentLogId points to one of our logs)
    const childLogs = allLogs.filter((l) => l.parentLogId != null && structLogIds.has(l.parentLogId));
    setSelectedLogIds(new Set([...structLogs, ...childLogs].map((l) => l.id)));
  }, [allLogs, structureId]);

  // ── Session restore when structure changes ──
  useEffect(() => {
    if (!structureId) { setStaged([]); return; }
    const restored = loadSession(structureId);
    setStaged(restored);
  }, [structureId]);

  // ── Session save whenever staged changes ──
  useEffect(() => {
    if (structureId) saveSession(structureId, staged);
  }, [staged, structureId]);

  // ── Auto-assign by filename ──
  const tryAutoAssign = useCallback(async (
    photoId: string,
    fileName: string,
    objectPath: string,
  ) => {
    if (selectedLogIds.size === 0) return;
    const stem = filenameStem(fileName);
    const filePrefix = extractFilePrefix(fileName);

    for (const logId of selectedLogIds) {
      const logMeta = activeLogs.find((l: any) => l.id === logId);
      const logPrefix = (logMeta?.photoPrefix ?? "").toUpperCase();
      const logPad = logMeta?.photoPad ?? 3;
      // If the log has a prefix, compare alpha-only portions (e.g. "N-" logPrefix → "N", "N" filePrefix → match).
      const logAlpha = logPrefix.replace(/[^A-Z]/g, "");
      if (logAlpha && filePrefix && filePrefix !== logAlpha) continue;

      const entries = queryClient.getQueryData<any[]>(getListPhotoEntriesQueryKey(logId));
      if (!entries) continue;
      const match = entries.find(
        (e) => e.photoNumber && !e.photoUrl &&
          photoEntryMatchesStem(e.photoNumber, e.photoEndNumber, stem, logPrefix, logPad)
      );
      if (!match) continue;

      const matchedNum = findMatchingPhotoNumber(match.photoNumber, match.photoEndNumber, stem, logPrefix, logPad)
        ?? match.photoNumber;

      const rangeStart = parseInt(match.photoNumber, 10);
      const rangeEnd = match.photoEndNumber ? parseInt(match.photoEndNumber, 10) : NaN;
      const isRange = !isNaN(rangeStart) && !isNaN(rangeEnd) && rangeEnd > rangeStart;

      // Update the matched entry — if it's a range, collapse it to just the matched number.
      await new Promise<void>((resolve) => {
        updateEntry.mutate(
          {
            logId,
            id: match.id,
            data: {
              photoUrl: objectPath,
              ...(isRange ? { photoNumber: matchedNum, photoEndNumber: null } : {}),
            },
          },
          {
            onSuccess: () => {
              queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(logId) });
              resolve();
            },
            onError: () => resolve(),
          }
        );
      });

      // If it was a range, create a sibling entry for every other number in the range.
      if (isRange) {
        const matchedInt = parseInt(matchedNum, 10);
        const siblings: number[] = [];
        for (let n = rangeStart; n <= rangeEnd; n++) {
          if (n !== matchedInt) siblings.push(n);
        }
        for (const n of siblings) {
          await new Promise<void>((resolve) => {
            createEntry.mutate(
              {
                logId,
                data: {
                  sortOrder: match.sortOrder ?? 0,
                  dso: match.dso ?? 0,
                  entryType: match.entryType ?? "inventory",
                  photoNumber: String(n),
                  ...(match.category ? { category: match.category } : {}),
                  ...(match.description ? { description: match.description } : {}),
                  ...(match.location ? { location: match.location } : {}),
                  ...(match.looking ? { looking: match.looking } : {}),
                  ...(match.fua != null ? { fua: match.fua } : {}),
                  ...(match.isRequired != null ? { isRequired: match.isRequired } : {}),
                },
              },
              {
                onSuccess: () => {
                  queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(logId) });
                  resolve();
                },
                onError: () => resolve(),
              }
            );
          });
        }
      }

      setStaged((prev) => prev.map((p) => (p.id === photoId ? { ...p, assigned: true } : p)));
      return; // stop after first successful assignment
    }
  }, [selectedLogIds, queryClient, updateEntry, createEntry, activeLogs]);

  // ── Drop handler — creates local previews, immediately attempts pre-matching ──
  const handleFiles = useCallback((files: File[]) => {
    // Collect all unassigned entries from selected logs for pre-matching.
    // Group by logId so we can also look up the log's prefix for prefix-gated matching.
    // Use activeLogs directly — queryClient cache may be empty when photos are first dropped.
    const entriesByLog: Array<{
      photoNumber: string;
      photoEndNumber: string | null | undefined;
      logPrefix: string;
      logPad: number;
    }> = [];
    const entryNumSet = new Set<string>();
    for (const logId of selectedLogIds) {
      const logMeta = activeLogs.find((l: any) => l.id === logId);
      const logPrefix = (logMeta?.photoPrefix ?? "").toUpperCase();
      const logPad = logMeta?.photoPad ?? 3;
      const logEntries = queryClient.getQueryData<any[]>(getListPhotoEntriesQueryKey(logId));
      if (logEntries) {
        for (const e of logEntries) {
          if (e.photoNumber && !e.photoUrl) {
            entriesByLog.push({ photoNumber: e.photoNumber, photoEndNumber: e.photoEndNumber, logPrefix, logPad });
            entryNumSet.add(e.photoNumber);
          }
        }
      }
    }

    let matchCount = 0;
    const newPhotos: StagedPhoto[] = files.map((file) => {
      const stem = filenameStem(file.name);
      const filePrefix = extractFilePrefix(file.name);
      // Only match if: no log prefix set, OR the file's alpha prefix (ignoring punctuation)
      // matches the log prefix's alpha part (e.g. filePrefix "N" matches logPrefix "N-").
      const match = entriesByLog.find((e) => {
        const logAlpha = e.logPrefix.replace(/[^A-Z]/g, "");
        if (logAlpha && filePrefix && filePrefix !== logAlpha) return false;
        return photoEntryMatchesStem(e.photoNumber, e.photoEndNumber, stem, e.logPrefix, e.logPad);
      });
      if (match) matchCount++;
      return {
        id: `${Date.now()}-${Math.random()}`,
        file,
        fileName: file.name,
        lastModified: file.lastModified,
        dateTaken: null,
        dateTakenSource: null,
        previewUrl: URL.createObjectURL(file),
        objectPath: null,
        uploading: false,
        error: false,
        assigned: false,
        hidden: false,
        quality: null,
        analyzingQuality: false,
        preMatchLabel: match
        ? (() => {
            const stem = filenameStem(file.name);
            const matchedNum = findMatchingPhotoNumber(match.photoNumber, match.photoEndNumber, stem, match.logPrefix, match.logPad);
            return formatPhotoName(matchedNum ?? match.photoNumber, match.logPrefix, match.logPad) ?? matchedNum ?? match.photoNumber;
          })()
        : null,
        stamped: false,
        fileSize: file.size,
        width: null,
        height: null,
      };
    });

    setStaged((prev) => [...prev, ...newPhotos]);

    // Load pixel dimensions immediately so aspect-ratio checks work without upload.
    for (const photo of newPhotos) {
      loadImageElement(photo.previewUrl).then((img) => {
        setStaged((prev) => prev.map((p) =>
          p.id === photo.id && (p.width == null || p.height == null)
            ? { ...p, width: img.naturalWidth, height: img.naturalHeight }
            : p
        ));
      }).catch(() => {});
    }

    // Warn when no files matched any log entry
    if (files.length > 0 && entryNumSet.size > 0 && matchCount === 0) {
      setMatchWarning({
        entryNums: Array.from(entryNumSet).sort((a, b) => {
          const na = parseInt(a), nb = parseInt(b);
          return isNaN(na) || isNaN(nb) ? a.localeCompare(b) : na - nb;
        }),
        fileNames: files.map((f) => f.name),
      });
    }

    for (const photo of newPhotos) {
      // EXIF / filename date — runs on local file, no network needed
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
      readExifDateTaken(photo.file!).then((exifDate) => {
        if (exifDate) {
          setStaged((prev) =>
            prev.map((p) => p.id === photo.id
              ? { ...p, dateTaken: exifDate.getTime(), dateTakenSource: "exif" as const }
              : p)
          );
        } else {
          const fnDate = parseFilenameDate(photo.file!.name);
          if (fnDate) {
            setStaged((prev) =>
              prev.map((p) => p.id === photo.id
                ? { ...p, dateTaken: fnDate.getTime(), dateTakenSource: "filename" as const }
                : p)
            );
          }
        }
      });
    }
  }, [selectedLogIds, queryClient, activeLogs]);

  // ── Upload all pending — sends locally-staged photos to the server ──
  const handleUploadAll = useCallback(() => {
    const pending = staged.filter((p) => p.file && !p.objectPath && !p.uploading && !p.error);
    if (!pending.length) return;
    setStaged((prev) =>
      prev.map((p) => pending.some((x) => x.id === p.id) ? { ...p, uploading: true } : p)
    );
    for (const photo of pending) {
      uploadFile(photo.file!)
        .then(async (objectPath) => {
          setStaged((prev) => prev.map((p) => p.id === photo.id ? { ...p, uploading: false, objectPath } : p));
          await tryAutoAssign(photo.id, photo.fileName, objectPath);
        })
        .catch(() => {
          setStaged((prev) => prev.map((p) => p.id === photo.id ? { ...p, uploading: false, error: true } : p));
        });
    }
  }, [staged, tryAutoAssign]);

  // ── Auto-select ──
  // Scores all unscored photos first, then hides the lower-quality photo from
  // each burst pair (two photos taken within SIMILAR_WINDOW_MS of each other).
  const handleAutoSelect = useCallback(async () => {
    setAutoSelecting(true);
    try {
      const snapshot = staged;
      const unscored = snapshot.filter((p) => !p.quality && !p.error && !p.analyzingQuality);

      // Step 1: score anything that hasn't been scored yet
      if (unscored.length > 0) {
        setStaged((prev) =>
          prev.map((p) => unscored.some((u) => u.id === p.id) ? { ...p, analyzingQuality: true } : p)
        );
        const qualityResults = new Map<string, PhotoQuality | null>();
        await Promise.all(
          unscored.map(async (photo) => {
            try {
              qualityResults.set(photo.id, await analyzeQuality(photo.previewUrl));
            } catch {
              qualityResults.set(photo.id, null);
            }
          })
        );

        // Step 2: merge scores and run selection in a single state update
        setStaged((prev) => {
          const withQuality = prev.map((p) => {
            if (!qualityResults.has(p.id)) return p;
            const q = qualityResults.get(p.id) ?? null;
            return { ...p, analyzingQuality: false, ...(q ? { quality: q } : {}) };
          });
          const pairs = findSimilarPairs(withQuality);
          const toHide = new Set<string>();
          for (const [a, b] of pairs) {
            if (a.quality && b.quality) {
              toHide.add(a.quality.score >= b.quality.score ? b.id : a.id);
            }
          }
          return withQuality.map((p) => toHide.has(p.id) ? { ...p, hidden: true } : p);
        });
      } else {
        // All already scored — just run selection
        setStaged((prev) => {
          const pairs = findSimilarPairs(prev);
          const toHide = new Set<string>();
          for (const [a, b] of pairs) {
            if (a.quality && b.quality) {
              toHide.add(a.quality.score >= b.quality.score ? b.id : a.id);
            }
          }
          return prev.map((p) => toHide.has(p.id) ? { ...p, hidden: true } : p);
        });
      }
    } finally {
      setAutoSelecting(false);
    }
  }, [staged]);

  // ── Date stamp ──
  const executeStamp = useCallback(async (targets: StagedPhoto[], rejectFilenameDates: boolean) => {
    setStampConfirm(null);
    setStampingProgress({ done: 0, total: targets.length });
    for (let i = 0; i < targets.length; i++) {
      const p = targets[i];
      // If user rejected filename dates, stamp those photos with lastModified instead
      const stampPhoto = (rejectFilenameDates && p.dateTakenSource === "filename")
        ? { ...p, dateTaken: null }
        : p;
      try {
        const objectPath = await applyDateStamp(stampPhoto);
        const previewUrl = `/api/storage${objectPath}`;
        setStaged((prev) => prev.map((x) => x.id === p.id ? { ...x, objectPath, previewUrl, stamped: true } : x));
      } catch (err) {
        console.error("Stamp failed for", p.fileName, err);
      }
      setStampingProgress({ done: i + 1, total: targets.length });
    }
    setStampingProgress(null);
  }, []);

  const handleStampDates = useCallback(() => {
    const targets = staged.filter((p) => !p.uploading && !p.error && !p.stamped && !!p.objectPath);
    if (!targets.length) return;
    const filenamePhotos = targets.filter((p) => p.dateTakenSource === "filename");
    if (filenamePhotos.length > 0) {
      setStampConfirm({ targets, filenamePhotos });
    } else {
      void executeStamp(targets, false);
    }
  }, [staged, executeStamp]);

  // ── Download all ──
  const handleDownloadAll = useCallback(async () => {
    const targets = staged.filter((p) => !p.hidden && !!p.objectPath);
    if (!targets.length) return;
    setDownloadingAll(true);
    for (const p of targets) {
      try { await downloadPhoto(p.objectPath!, p.fileName); } catch {}
      await new Promise((r) => setTimeout(r, 300)); // small delay between downloads
    }
    setDownloadingAll(false);
  }, [staged]);

  // ── Clear session ──
  const handleClearSession = useCallback(() => {
    staged.forEach((p) => { if (p.file && p.previewUrl.startsWith("blob:")) URL.revokeObjectURL(p.previewUrl); });
    setStaged([]);
    setPendingAssign(null);
    if (structureId) clearSession(structureId);
  }, [staged, structureId]);

  // ── Import photos below — create a new entry per staged photo, then clear them ──
  const handleImportBelow = useCallback(async () => {
    const logId = activeLogs[0]?.id;
    if (!logId) return;
    const toImport = staged.filter((p) => !!p.objectPath && !p.assigned && !p.hidden && !p.error);
    if (!toImport.length) return;

    // Compute next available sort order from cached entries
    const existing = queryClient.getQueryData<any[]>(getListPhotoEntriesQueryKey(logId)) ?? [];
    let nextOrder = existing.length > 0 ? Math.max(...existing.map((e) => e.sortOrder ?? 0)) + 1 : 1;

    for (const photo of toImport) {
      await new Promise<void>((resolve) => {
        createEntry.mutate(
          {
            logId,
            data: {
              sortOrder: nextOrder++,
              dso: 0,
              entryType: "inventory",
              photoUrl: photo.objectPath!,
            },
          },
          {
            onSuccess: () => {
              queryClient.invalidateQueries({ queryKey: getListPhotoEntriesQueryKey(logId) });
              resolve();
            },
            onError: () => resolve(),
          }
        );
      });
    }

    // Remove imported photos from the drop zone
    const importedIds = new Set(toImport.map((p) => p.id));
    setStaged((prev) => {
      prev.filter((p) => importedIds.has(p.id)).forEach((p) => {
        if (p.file && p.previewUrl.startsWith("blob:")) URL.revokeObjectURL(p.previewUrl);
      });
      return prev.filter((p) => !importedIds.has(p.id));
    });
    if (pendingAssign && importedIds.has(pendingAssign.id)) setPendingAssign(null);
  }, [staged, activeLogs, queryClient, createEntry, pendingAssign]);

  const handleResizePhotos = useCallback(async (photos: StagedPhoto[]): Promise<PhotoCorrection[]> => {
    if (!maxFileSizeMB) return [];
    const maxBytes = maxFileSizeMB * 1024 * 1024;
    const corrections: PhotoCorrection[] = [];
    setResizingIds(new Set(photos.map((p) => p.id)));
    for (const photo of photos) {
      try {
        const { objectPath, previewUrl, fileSize } = await resizePhoto(
          { previewUrl: photo.previewUrl, fileSize: photo.fileSize, fileName: photo.fileName },
          maxBytes,
        );
        if (photo.file && photo.previewUrl.startsWith("blob:")) URL.revokeObjectURL(photo.previewUrl);
        corrections.push({ id: photo.id, objectPath, previewUrl, fileSize, width: null, height: null });
        setStaged((prev) =>
          prev.map((p) => p.id === photo.id ? { ...p, objectPath, previewUrl, fileSize, width: null, height: null } : p),
        );
        if (!photo.assigned) await tryAutoAssign(photo.id, photo.fileName, objectPath);
      } catch {
        // leave the photo as-is if resize fails
      }
      setResizingIds((prev) => { const next = new Set(prev); next.delete(photo.id); return next; });
    }
    return corrections;
  }, [maxFileSizeMB, tryAutoAssign]);

  // ── Auto center-crop photos to the required aspect ratio ──
  const handleAutoCrop = useCallback(async (photos: StagedPhoto[]): Promise<PhotoCorrection[]> => {
    const ratioVal = parseRatio(requirements.aspectRatio);
    if (ratioVal == null || photos.length === 0) return [];
    const corrections: PhotoCorrection[] = [];
    setCorrecting({ phase: "Cropping", done: 0, total: photos.length });
    for (let i = 0; i < photos.length; i++) {
      const photo = photos[i];
      try {
        const res = await autoCropToRatio(photo.previewUrl, photo.fileName, ratioVal);
        if (photo.file && photo.previewUrl.startsWith("blob:")) URL.revokeObjectURL(photo.previewUrl);
        corrections.push({ id: photo.id, objectPath: res.objectPath, previewUrl: res.previewUrl, fileSize: res.fileSize, width: res.width, height: res.height });
        setStaged((prev) => prev.map((p) => p.id === photo.id
          ? { ...p, objectPath: res.objectPath, previewUrl: res.previewUrl, fileSize: res.fileSize, width: res.width, height: res.height }
          : p));
        if (!photo.assigned) await tryAutoAssign(photo.id, photo.fileName, res.objectPath);
      } catch (err) {
        console.error("Auto-crop failed for", photo.fileName, err);
      }
      setCorrecting({ phase: "Cropping", done: i + 1, total: photos.length });
    }
    setCorrecting(null);
    return corrections;
  }, [requirements.aspectRatio, tryAutoAssign]);

  // ── Rotate a single photo 90° clockwise (orientation fix before crop) ──
  const handleRotate = useCallback(async (photo: StagedPhoto) => {
    setCorrecting({ phase: "Rotating", done: 0, total: 1 });
    try {
      const res = await rotateAndUpload(photo.previewUrl, photo.fileName);
      if (photo.file && photo.previewUrl.startsWith("blob:")) URL.revokeObjectURL(photo.previewUrl);
      setStaged((prev) => prev.map((p) => p.id === photo.id
        ? { ...p, objectPath: res.objectPath, previewUrl: res.previewUrl, fileSize: res.fileSize, width: res.width, height: res.height }
        : p));
      if (!photo.assigned) await tryAutoAssign(photo.id, photo.fileName, res.objectPath);
    } catch (err) {
      console.error("Rotate failed for", photo.fileName, err);
    }
    setCorrecting(null);
  }, [tryAutoAssign]);

  // ── Fix all: run corrections in fixed order CROP → RESIZE → STAMP ──
  // Deterministic: each step returns the photos it changed, and we apply those
  // updates to a local working snapshot so the next step reads fresh data
  // without waiting on a React re-render.
  const handleFixAll = useCallback(async () => {
    const ratioVal = parseRatio(requirements.aspectRatio);
    const maxBytes = requirements.maxSizeMB ? requirements.maxSizeMB * 1024 * 1024 : null;

    const apply = (list: StagedPhoto[], corrections: PhotoCorrection[]): StagedPhoto[] => {
      if (corrections.length === 0) return list;
      const byId = new Map(corrections.map((c) => [c.id, c]));
      return list.map((p) => {
        const c = byId.get(p.id);
        return c ? { ...p, ...c } : p;
      });
    };

    let working = stagedRef.current.filter(
      (p) => !p.assigned && !p.hidden && !p.error && !p.uploading && !!p.objectPath,
    );

    // 1) CROP — load any missing dimensions first so the crop check is accurate.
    if (ratioVal != null) {
      const needDims = working.filter((p) => p.width == null || p.height == null);
      if (needDims.length > 0) {
        const dims = await Promise.all(
          needDims.map(async (p) => {
            try {
              const img = await loadImageElement(p.previewUrl);
              return { id: p.id, w: img.naturalWidth, h: img.naturalHeight };
            } catch {
              return null;
            }
          }),
        );
        const dimMap = new Map(dims.filter((d): d is { id: string; w: number; h: number } => !!d).map((d) => [d.id, d]));
        working = working.map((p) => {
          const d = dimMap.get(p.id);
          return d ? { ...p, width: d.w, height: d.h } : p;
        });
      }
      const cropSet = working.filter((p) => ratioNeedsCrop(p.width, p.height, ratioVal));
      if (cropSet.length > 0) {
        working = apply(working, await handleAutoCrop(cropSet));
      }
    }

    // 2) RESIZE
    if (maxBytes != null) {
      const oversized = working.filter((p) => p.fileSize != null && p.fileSize > maxBytes);
      if (oversized.length > 0) {
        working = apply(working, await handleResizePhotos(oversized));
      }
    }

    // 3) STAMP
    if (requirements.stampRequired) {
      const stampSet = working.filter((p) => !p.stamped);
      if (stampSet.length > 0) {
        await executeStamp(stampSet, false);
      }
    }
  }, [requirements.aspectRatio, requirements.maxSizeMB, requirements.stampRequired, handleAutoCrop, handleResizePhotos, executeStamp]);

  const handleStagedClick = (photo: StagedPhoto) => {
    setPendingAssign((prev) => prev?.id === photo.id ? null : photo);
  };

  const handleAssigned = (_entryId: number) => {
    if (!pendingAssign) return;
    setStaged((prev) => prev.map((p) => p.id === pendingAssign.id ? { ...p, assigned: true } : p));
    setPendingAssign(null);
  };

  const handleRemoveStaged = (id: string) => {
    setStaged((prev) => {
      const photo = prev.find((p) => p.id === id);
      if (photo?.file && photo.previewUrl.startsWith("blob:")) URL.revokeObjectURL(photo.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
    if (pendingAssign?.id === id) setPendingAssign(null);
  };

  const handleReorderStaged = (newVisibleIds: string[]) => {
    setStaged((prev) => {
      const visibleSet = new Set(newVisibleIds);
      const visibleMap = new Map(prev.filter((p) => visibleSet.has(p.id)).map((p) => [p.id, p]));
      const reordered = newVisibleIds.map((id) => visibleMap.get(id)!).filter(Boolean);
      const visibleIndices = prev.reduce<number[]>((acc, p, i) => {
        if (visibleSet.has(p.id)) acc.push(i);
        return acc;
      }, []);
      const result = [...prev];
      reordered.forEach((p, i) => { result[visibleIndices[i]] = p; });
      return result;
    });
  };

  const handleCropped = (updates: CropUpdate[]) => {
    setStaged((prev) =>
      prev.map((p) => {
        const u = updates.find((x) => x.id === p.id);
        if (!u) return p;
        if (p.file && p.previewUrl.startsWith("blob:")) URL.revokeObjectURL(p.previewUrl);
        return { ...p, objectPath: u.objectPath, previewUrl: u.previewUrl, width: null, height: null };
      })
    );
    setCropTarget(null);
  };

  return (
    <div className="h-screen bg-background flex flex-col overflow-hidden">
      <AppNav />
      <main className="flex-1 p-6 flex flex-col gap-4 max-w-[1400px] mx-auto w-full overflow-y-auto">
        {/* Page header with back button */}
        <div className="flex items-center gap-3">
          <Link href="/photos">
            <button className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors">
              <ArrowLeft className="h-4 w-4" /> All Structures
            </button>
          </Link>
          <span className="text-muted-foreground/40">/</span>
          {logsLoading
            ? <span className="text-sm text-muted-foreground">Loading…</span>
            : <>
                <span className="font-semibold font-mono">
                  {structureId.startsWith("__noid_") ? `Log #${structureId.slice(7)}` : structureId}
                </span>
                {linkedChildStructureIds.size > 0 && (
                  <Badge className="text-xs bg-amber-100 text-amber-800 border border-amber-200 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-700">
                    Combined · {[structureId, ...linkedChildStructureIds].length} structures
                  </Badge>
                )}
              </>
          }
        </div>

        {/* Pending assign hint */}
        {pendingAssign && (
          <p className="text-sm text-primary font-medium bg-primary/5 border border-primary/20 rounded px-3 py-2">
            Photo selected — click a highlighted row in the log below to assign it.
          </p>
        )}

        {/* Drop zone */}
        <DropZone
          staged={staged}
          onFiles={handleFiles}
          onAssign={handleStagedClick}
          onRemove={handleRemoveStaged}
          onReorder={handleReorderStaged}
          onAutoSelect={handleAutoSelect}
          onCropRequest={(photo) => setCropTarget(photo)}
          onStampDates={handleStampDates}
          onDownloadAll={handleDownloadAll}
          onClearSession={handleClearSession}
          onUploadAll={handleUploadAll}
          showHidden={showHidden}
          onToggleShowHidden={() => setShowHidden((v) => !v)}
          stampingProgress={stampingProgress}
          downloadingAll={downloadingAll}
          pendingAssign={pendingAssign}
          requirements={requirements}
          onRequirementsChange={setRequirements}
          resizingIds={resizingIds}
          onResizeRequest={handleResizePhotos}
          onAutoCrop={handleAutoCrop}
          onRotate={handleRotate}
          onFixAll={handleFixAll}
          correcting={correcting}
          matchWarning={matchWarning}
          onDismissMatchWarning={() => setMatchWarning(null)}
          autoSelecting={autoSelecting}
          onImportBelow={handleImportBelow}
          logPrefix={activeLogs[0]?.photoPrefix}
          logPad={activeLogs[0]?.photoPad}
        />

        {/* Flat intermixed entries table */}
        {activeLogs.length === 0 ? (
          <div className="flex items-center justify-center text-muted-foreground text-sm py-8">
            {logsLoading ? "Loading log entries…" : "No logs found for this structure."}
          </div>
        ) : (
          <FlatEntriesTable
            activeLogs={activeLogs}
            pendingAssign={pendingAssign}
            onAssigned={handleAssigned}
            maxFileSizeMB={maxFileSizeMB}
          />
        )}
      </main>

      {/* Filename stamp confirmation */}
      {stampConfirm && (
        <FilenameStampConfirmModal
          filenamePhotos={stampConfirm.filenamePhotos}
          onApply={() => void executeStamp(stampConfirm.targets, false)}
          onSkip={() => void executeStamp(stampConfirm.targets, true)}
          onClose={() => setStampConfirm(null)}
        />
      )}

      {/* Crop modal */}
      {cropTarget && (
        <CropModal
          photo={cropTarget}
          allPhotos={staged}
          onClose={() => setCropTarget(null)}
          onCropped={handleCropped}
          initialRatio={requirements.aspectRatio}
        />
      )}
    </div>
  );
}

import { jsPDF } from "jspdf";

// ─────────────────────────────────────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────────────────────────────────────
export interface ReportEntry {
  photoNumber?: string | null;
  category?: string | null;
  description?: string | null;
  location?: string | null;
  looking?: string | null;
  photoUrl?: string | null;
  dso?: number | null;
}

export interface ReportMeta {
  inspector?: string | null;
  structureId?: string | null;
  date?: string | null;
  state?: string | null;
  title?: string | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Image loading
// ─────────────────────────────────────────────────────────────────────────────
interface ImgData {
  data: string;    // base64 JPEG data URL
  width: number;
  height: number;
}

async function loadImgData(url: string): Promise<ImgData | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    return await new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d");
        if (!ctx) { URL.revokeObjectURL(blobUrl); resolve(null); return; }
        ctx.drawImage(img, 0, 0);
        const data = canvas.toDataURL("image/jpeg", 0.88);
        URL.revokeObjectURL(blobUrl);
        resolve({ data, width: img.naturalWidth, height: img.naturalHeight });
      };
      img.onerror = () => { URL.revokeObjectURL(blobUrl); resolve(null); };
      img.src = blobUrl;
    });
  } catch {
    return null;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Layout constants  (Letter page, units = pt)
// ─────────────────────────────────────────────────────────────────────────────
const PW = 612;
const PH = 792;
const ML = 36;   // left margin
const MT = 36;   // top margin
const MB = 36;   // bottom margin
const CW = PW - ML * 2;   // content width = 540

// After drawing the header, y will sit at ~106 pt from top.
// First-page usable height for photos: 792 - 106 - 36 = 650
// Subsequent pages: 792 - 36 - 36 = 720
const HEADER_H   = 70;    // height consumed by header (measured)
const LABEL_H    = 48;    // pt reserved below each image for text labels
const SLOT_GAP   = 18;    // vertical gap between the two photos on a page
const IMG_H_P1   = Math.floor((PH - MT - HEADER_H - MB - SLOT_GAP - LABEL_H * 2) / 2); // ~261
const IMG_H_REST = Math.floor((PH - MT - MB - SLOT_GAP - LABEL_H * 2) / 2);             // ~306

// ─────────────────────────────────────────────────────────────────────────────
// Header (first page)
// ─────────────────────────────────────────────────────────────────────────────
function drawHeader(doc: jsPDF, meta: ReportMeta): number {
  let y = MT;

  // ── Two-column metadata ──
  doc.setFontSize(9);

  // Left
  doc.setFont("helvetica", "bold");
  doc.text("Inspector:", ML, y + 11);
  doc.setFont("helvetica", "normal");
  doc.text(meta.inspector || "—", ML + 56, y + 11);

  doc.setFont("helvetica", "bold");
  doc.text("Inspection Date:", ML, y + 24);
  doc.setFont("helvetica", "normal");
  doc.text(meta.date || "—", ML + 82, y + 24);

  // Right
  const rx = PW - ML;
  doc.setFont("helvetica", "bold");
  doc.text("Structure Number:", rx - 200, y + 11);
  doc.setFont("helvetica", "normal");
  doc.text(meta.structureId || "—", rx, y + 11, { align: "right" });

  doc.setFont("helvetica", "bold");
  doc.text("Facility Carried:", rx - 200, y + 24);
  doc.setFont("helvetica", "normal");
  doc.text(meta.state || "—", rx, y + 24, { align: "right" });

  // Center title
  doc.setFontSize(11);
  doc.setFont("helvetica", "bold");
  doc.text("Bridge Inspection Report", PW / 2, y + 18, { align: "center" });

  y += 38;

  // Divider
  doc.setDrawColor(180, 180, 180);
  doc.setLineWidth(0.5);
  doc.line(ML, y, PW - ML, y);
  y += 14;

  // "Pictures" heading
  doc.setFontSize(13);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(20, 20, 20);
  doc.text("Pictures", ML, y);
  y += 18;

  // Reset
  doc.setTextColor(0, 0, 0);
  return y;
}

// ─────────────────────────────────────────────────────────────────────────────
// Single photo slot
// ─────────────────────────────────────────────────────────────────────────────
function drawPhotoSlot(
  doc: jsPDF,
  entry: ReportEntry,
  imgData: ImgData | null,
  y: number,
  maxImgH: number,
): number {
  // ── Image ──
  let imgW = CW;
  let imgH = maxImgH;

  if (imgData) {
    const aspect = imgData.width / imgData.height;
    imgH = Math.min(maxImgH, CW / aspect);
    imgW = Math.min(CW, imgH * aspect);
  }

  const imgX = ML + (CW - imgW) / 2;

  if (imgData) {
    doc.addImage(imgData.data, "JPEG", imgX, y, imgW, imgH);
  } else {
    // Placeholder
    doc.setFillColor(230, 230, 230);
    doc.rect(ML, y, CW, maxImgH, "F");
    doc.setFontSize(9);
    doc.setFont("helvetica", "italic");
    doc.setTextColor(160, 160, 160);
    doc.text("Photo not available", ML + CW / 2, y + maxImgH / 2, { align: "center" });
    doc.setTextColor(0, 0, 0);
    imgH = maxImgH;
  }

  y += imgH + 7;

  // ── Labels ──
  const photoNumLabel = entry.photoNumber ? `PHOTO ${entry.photoNumber}` : null;
  const categoryLabel = entry.category ?? null;
  const line1 = [photoNumLabel, categoryLabel].filter(Boolean).join("    ");

  doc.setFontSize(9);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(30, 30, 30);
  doc.text(line1 || "—", ML, y);
  y += 13;

  const descText =
    entry.description ||
    [entry.location, entry.looking].filter(Boolean).join(" — ") ||
    "—";
  const splitDesc = doc.splitTextToSize(descText, CW - 72);

  doc.setFont("helvetica", "bold");
  doc.text("Description", ML, y);
  doc.setFont("helvetica", "normal");
  doc.text(splitDesc[0] || "", ML + 72, y);
  y += 13;

  if (splitDesc.length > 1) {
    doc.text(splitDesc.slice(1).join(" "), ML + 72, y);
    y += 13;
  }

  doc.setTextColor(0, 0, 0);
  return y;
}

// ─────────────────────────────────────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────────────────────────────────────
export async function generatePhotoReport(
  entries: ReportEntry[],
  meta: ReportMeta,
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  const photoEntries = entries.filter((e) => e.photoUrl);
  if (photoEntries.length === 0) return;

  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "letter" });

  let y = drawHeader(doc, meta);

  for (let i = 0; i < photoEntries.length; i++) {
    const slotOnPage = i % 2;
    const isNewPage = i > 0 && slotOnPage === 0;
    const isFirstPage = i < 2;

    if (isNewPage) {
      doc.addPage();
      y = MT;
    } else if (slotOnPage === 1) {
      y += SLOT_GAP;
    }

    const entry = photoEntries[i];
    const maxImgH = isFirstPage ? IMG_H_P1 : IMG_H_REST;
    const imgData = entry.photoUrl
      ? await loadImgData(`/api/storage${entry.photoUrl}`)
      : null;

    y = drawPhotoSlot(doc, entry, imgData, y, maxImgH);
    onProgress?.(i + 1, photoEntries.length);
  }

  const fileName = [
    meta.state,
    meta.structureId,
    "Photo-Report.pdf",
  ].filter(Boolean).join("-");

  doc.save(fileName);
}

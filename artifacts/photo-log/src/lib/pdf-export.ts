import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { PhotoLog, PhotoEntry } from "@workspace/api-client-react";
import type { ColumnVisibility } from "./template-store";

export interface PdfExportOptions {
  hiddenColumns?: ColumnVisibility;
  fuaLabel?: string;
  isNC?: boolean;
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function groupByCategory(entries: PhotoEntry[]): { category: string; items: PhotoEntry[] }[] {
  const groups: { category: string; items: PhotoEntry[] }[] = [];
  const seen = new Map<string, PhotoEntry[]>();
  for (const e of entries) {
    const cat = e.category || "Uncategorized";
    if (!seen.has(cat)) {
      const arr: PhotoEntry[] = [];
      seen.set(cat, arr);
      groups.push({ category: cat, items: arr });
    }
    seen.get(cat)!.push(e);
  }
  return groups;
}

function photoNumDisplay(e: PhotoEntry): string {
  if (!e.photoNumber) return "";
  if (e.photoEndNumber) return `${e.photoNumber}–${e.photoEndNumber}`;
  return e.photoNumber;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRow = any[][];

// ── Main export ───────────────────────────────────────────────────────────────
export function exportPhotoLogToPDF(
  log: PhotoLog,
  entries: PhotoEntry[],
  opts: PdfExportOptions = {}
) {
  const { hiddenColumns: hc, fuaLabel = "FUA", isNC = false } = opts;

  const doc = new jsPDF("portrait", "pt", "letter");
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 40;

  // ── Log title & state ────────────────────────────────────────────────────
  doc.setFontSize(15);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(0, 0, 0);
  doc.text(log.title || "Photo Log", margin, 46);

  if (log.state) {
    doc.setFontSize(8.5);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(120, 120, 120);
    doc.text(log.state, pageW - margin, 46, { align: "right" });
    doc.setTextColor(0, 0, 0);
  }

  doc.setDrawColor(210, 210, 210);
  doc.setLineWidth(0.5);
  doc.line(margin, 54, pageW - margin, 54);

  // ── Metadata fields ──────────────────────────────────────────────────────
  const field = (label: string, value: string, x: number, fy: number) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(130, 130, 130);
    doc.text(label.toUpperCase(), x, fy);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(0, 0, 0);
    doc.text(value || "—", x, fy + 11);
  };

  const c1 = margin, c2 = 172, c3 = 300, c4 = 428, c5 = 510;
  let y = 68;

  field("Structure ID", log.structureId || "", c1, y);
  field("Date", log.date || "", c2, y);
  field("Team", log.team || "", c3, y);
  field("Camera", log.camera || "", c4, y);
  if (log.sheet != null) {
    field("Sheet", `${log.sheet} of ${log.sheetOf ?? "?"}`, c5, y);
  }

  y += 30;
  field("Orientation", log.orientation || "", c1, y);
  if (isNC) {
    field("Flow Direction", (log as Record<string, unknown>).flowDirection as string || "", c2, y);
  } else {
    field("Upstream", log.upstream || "", c2, y);
  }
  if (log.latitude || log.longitude) {
    field("Lat / Lon", `${log.latitude || ""} / ${log.longitude || ""}`, c3, y);
  }

  y += 38;

  // ── Section builder ──────────────────────────────────────────────────────
  const buildSection = (
    title: string,
    sectionEntries: PhotoEntry[],
    isDefect: boolean,
    startY: number
  ): number => {
    if (sectionEntries.length === 0) return startY;

    // Section heading
    doc.setFontSize(9.5);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(50, 50, 50);
    doc.text(title, margin, startY);
    doc.setDrawColor(180, 180, 180);
    doc.setLineWidth(0.4);
    doc.line(margin + doc.getTextWidth(title) + 6, startY - 1, pageW - margin, startY - 1);
    startY += 6;

    const groups = groupByCategory(sectionEntries);

    // Column headers
    const headers: string[] = [];
    headers.push("DSO");
    headers.push("Photo Name");
    if (isDefect && !hc?.defFua) headers.push(fuaLabel);
    headers.push("Photo #");
    if (!hc?.photoEnd) headers.push("End #");
    if (isDefect) headers.push("Category");
    if (!isNC && !(isDefect ? hc?.defLocation : hc?.invLocation)) headers.push("Location");
    headers.push("Description");
    if (!(isDefect ? hc?.defLooking : hc?.invLooking)) headers.push("Looking");
    if (!isDefect) headers.push("Req");

    // Body rows — category header rows + entry rows
    const body: AnyRow = [];
    const catRowIndices: number[] = [];

    for (const { category, items } of groups) {
      catRowIndices.push(body.length);
      body.push([{
        content: category,
        colSpan: headers.length,
        styles: {
          fillColor: [238, 238, 238],
          fontStyle: "bold",
          textColor: [70, 70, 70],
          fontSize: 7.5,
          cellPadding: { top: 3, bottom: 3, left: 6, right: 4 },
        },
      }]);

      for (const e of items) {
        const row: string[] = [];
        row.push(e.dso != null ? String(e.dso) : "");
        row.push(e.photoName || "");
        if (isDefect && !hc?.defFua) row.push(e.fua ? "✓" : "");
        row.push(photoNumDisplay(e));
        if (!hc?.photoEnd) row.push(e.photoEndNumber || "");
        if (isDefect) row.push(e.category || "");
        if (!isNC && !(isDefect ? hc?.defLocation : hc?.invLocation)) row.push(e.location || "");
        row.push(e.description || "");
        if (!(isDefect ? hc?.defLooking : hc?.invLooking)) row.push(e.looking || "");
        if (!isDefect) row.push(e.isRequired ? "✓" : "");
        body.push(row);
      }
    }

    // Column widths
    const colStyles: Record<number, object> = {};
    let ci = 0;
    colStyles[ci++] = { cellWidth: 28, halign: "center" };
    colStyles[ci++] = { cellWidth: 72 };
    if (isDefect && !hc?.defFua) { colStyles[ci++] = { cellWidth: 26, halign: "center" }; }
    colStyles[ci++] = { cellWidth: 40, halign: "center" };
    if (!hc?.photoEnd) colStyles[ci++] = { cellWidth: 36, halign: "center" };
    if (isDefect) colStyles[ci++] = { cellWidth: 80 };
    if (!isNC && !(isDefect ? hc?.defLocation : hc?.invLocation)) colStyles[ci++] = { cellWidth: 68 };
    colStyles[ci++] = { cellWidth: "auto" };
    if (!(isDefect ? hc?.defLooking : hc?.invLooking)) colStyles[ci++] = { cellWidth: 64 };
    if (!isDefect) colStyles[ci++] = { cellWidth: 24, halign: "center" };

    autoTable(doc, {
      startY,
      head: [headers],
      body,
      theme: "grid",
      headStyles: {
        fillColor: [60, 60, 60],
        textColor: [255, 255, 255],
        fontStyle: "bold",
        fontSize: 7.5,
        cellPadding: { top: 4, bottom: 4, left: 4, right: 4 },
      },
      styles: {
        fontSize: 8,
        cellPadding: { top: 3, bottom: 3, left: 4, right: 4 },
        overflow: "linebreak",
        minCellHeight: 15,
        lineColor: [210, 210, 210],
        lineWidth: 0.3,
      },
      alternateRowStyles: { fillColor: [252, 252, 252] },
      columnStyles: colStyles,
      margin: { left: margin, right: margin },
    });

    return ((doc as unknown as Record<string, { finalY?: number }>).lastAutoTable?.finalY ?? startY) + 22;
  };

  const invEntries = entries
    .filter((e) => (e.entryType ?? "inventory") === "inventory")
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const defEntries = entries
    .filter((e) => (e.entryType ?? "inventory") === "defect")
    .sort((a, b) => a.sortOrder - b.sortOrder);

  y = buildSection("INVENTORY PHOTOS", invEntries, false, y);
  y = buildSection("DEFECT PHOTOS", defEntries, true, y);

  doc.save(`PhotoLog_${log.structureId || "Untitled"}_${log.date || ""}.pdf`);
}

// ── Structure export (combined / single) ──────────────────────────────────────

export interface StructurePdfExportOptions {
  fuaLabel?: string;
}

export function exportStructurePhotoLogToPDF(
  logs: PhotoLog[],
  entries: PhotoEntry[],
  structureId: string,
  opts: StructurePdfExportOptions = {}
) {
  const fuaLabel = opts.fuaLabel ?? "FUA";
  const multiLog = logs.length > 1;
  const firstLog = logs[0];

  const doc = new jsPDF("portrait", "pt", "letter");
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 40;

  // ── Title ────────────────────────────────────────────────────────────────
  doc.setFontSize(15);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(0, 0, 0);
  doc.text(structureId || "Photo Log", margin, 46);

  // Subtitle: single log title or "Combined · N logs"
  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(80, 80, 80);
  const subtitle = multiLog
    ? `Combined · ${logs.length} logs`
    : (firstLog?.title ?? "");
  if (subtitle) doc.text(subtitle, margin, 60);

  // State (top-right)
  const allSameState = logs.every((l) => l.state === firstLog?.state);
  if (firstLog?.state && allSameState) {
    doc.setFontSize(8.5);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(120, 120, 120);
    doc.text(firstLog.state, pageW - margin, 46, { align: "right" });
  }

  doc.setDrawColor(210, 210, 210);
  doc.setLineWidth(0.5);
  const ruleY = subtitle ? 68 : 54;
  doc.line(margin, ruleY, pageW - margin, ruleY);

  // ── Metadata fields ──────────────────────────────────────────────────────
  const field = (label: string, value: string, x: number, fy: number) => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(130, 130, 130);
    doc.text(label.toUpperCase(), x, fy);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(0, 0, 0);
    doc.text(value || "—", x, fy + 11);
  };

  const c1 = margin, c2 = 172, c3 = 300, c4 = 428;
  let y = ruleY + 12;

  const allSameDate = logs.every((l) => l.date === firstLog?.date);
  field("Structure ID", structureId, c1, y);
  if (allSameDate && firstLog?.date) field("Date", firstLog.date, c2, y);
  if (firstLog?.team) field("Team", firstLog.team, c3, y);
  if (firstLog?.camera) field("Camera", firstLog.camera, c4, y);

  y += 30;

  // If combined, list all log titles in small muted text
  if (multiLog) {
    doc.setFontSize(7.5);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(110, 110, 110);
    doc.text("LOGS INCLUDED", margin, y);
    y += 10;
    doc.setFont("helvetica", "normal");
    for (const log of logs) {
      doc.text(`• ${log.title ?? log.id}`, margin + 6, y);
      y += 11;
    }
    y += 4;
  }

  doc.setTextColor(0, 0, 0);
  doc.setDrawColor(210, 210, 210);
  doc.setLineWidth(0.3);
  doc.line(margin, y, pageW - margin, y);
  y += 14;

  // ── Section builder (no hidden columns, always show all) ──────────────────
  const buildSection = (
    title: string,
    sectionEntries: PhotoEntry[],
    isDefect: boolean,
    startY: number
  ): number => {
    if (sectionEntries.length === 0) return startY;

    doc.setFontSize(9.5);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(50, 50, 50);
    doc.text(title, margin, startY);
    doc.setDrawColor(180, 180, 180);
    doc.setLineWidth(0.4);
    doc.line(margin + doc.getTextWidth(title) + 6, startY - 1, pageW - margin, startY - 1);
    startY += 6;

    const groups = groupByCategory(sectionEntries);

    const headers: string[] = [];
    headers.push("DSO");
    headers.push("Photo Name");
    if (isDefect) headers.push(fuaLabel);
    headers.push("Photo #");
    headers.push("End #");
    if (isDefect) headers.push("Category");
    headers.push("Location");
    headers.push("Description");
    headers.push("Looking");
    if (!isDefect) headers.push("Req");

    const body: AnyRow = [];

    for (const { category, items } of groups) {
      body.push([{
        content: category,
        colSpan: headers.length,
        styles: {
          fillColor: [238, 238, 238],
          fontStyle: "bold",
          textColor: [70, 70, 70],
          fontSize: 7.5,
          cellPadding: { top: 3, bottom: 3, left: 6, right: 4 },
        },
      }]);

      for (const e of items) {
        const row: string[] = [];
        row.push(e.dso != null ? String(e.dso) : "");
        row.push(e.photoName || "");
        if (isDefect) row.push(e.fua ? "✓" : "");
        row.push(photoNumDisplay(e));
        row.push(e.photoEndNumber || "");
        if (isDefect) row.push(e.category || "");
        row.push(e.location || "");
        row.push(e.description || "");
        row.push(e.looking || "");
        if (!isDefect) row.push(e.isRequired ? "✓" : "");
        body.push(row);
      }
    }

    const colStyles: Record<number, object> = {};
    let ci = 0;
    colStyles[ci++] = { cellWidth: 28, halign: "center" };
    colStyles[ci++] = { cellWidth: 68 };
    if (isDefect) { colStyles[ci++] = { cellWidth: 24, halign: "center" }; }
    colStyles[ci++] = { cellWidth: 38, halign: "center" };
    colStyles[ci++] = { cellWidth: 32, halign: "center" };
    if (isDefect) colStyles[ci++] = { cellWidth: 72 };
    colStyles[ci++] = { cellWidth: 64 };
    colStyles[ci++] = { cellWidth: "auto" };
    colStyles[ci++] = { cellWidth: 58 };
    if (!isDefect) colStyles[ci++] = { cellWidth: 22, halign: "center" };

    autoTable(doc, {
      startY,
      head: [headers],
      body,
      theme: "grid",
      headStyles: {
        fillColor: [60, 60, 60],
        textColor: [255, 255, 255],
        fontStyle: "bold",
        fontSize: 7.5,
        cellPadding: { top: 4, bottom: 4, left: 4, right: 4 },
      },
      styles: {
        fontSize: 8,
        cellPadding: { top: 3, bottom: 3, left: 4, right: 4 },
        overflow: "linebreak",
        minCellHeight: 15,
        lineColor: [210, 210, 210],
        lineWidth: 0.3,
      },
      alternateRowStyles: { fillColor: [252, 252, 252] },
      columnStyles: colStyles,
      margin: { left: margin, right: margin },
    });

    return ((doc as unknown as Record<string, { finalY?: number }>).lastAutoTable?.finalY ?? startY) + 22;
  };

  const sorted = [...entries].sort((a, b) => {
    const dsoA = a.dso ?? 9999;
    const dsoB = b.dso ?? 9999;
    if (dsoA !== dsoB) return dsoA - dsoB;
    return (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
  });

  const invEntries = sorted.filter((e) => (e.entryType ?? "inventory") === "inventory");
  const defEntries = sorted.filter((e) => e.entryType === "defect");

  y = buildSection("INVENTORY PHOTOS", invEntries, false, y);
  y = buildSection("DEFECT PHOTOS", defEntries, true, y);

  const suffix = multiLog ? "_combined" : "";
  doc.save(`PhotoLog_${structureId || "Untitled"}_${firstLog?.date ?? ""}${suffix}.pdf`);
}

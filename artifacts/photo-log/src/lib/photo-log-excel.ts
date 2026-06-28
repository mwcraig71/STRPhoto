import * as XLSX from "xlsx";
import type { PhotoLog, PhotoEntry } from "@workspace/api-client-react";
import type { ParsedPhotoRow } from "./pdf-import";

// ── Export ────────────────────────────────────────────────────────────────────

export function exportPhotoLogToXlsx(log: PhotoLog, entries: PhotoEntry[], filenameOverride?: string): void {
  const wb = XLSX.utils.book_new();

  // ── Sheet 1: Info ──────────────────────────────────────────────────────────
  const infoData: (string | number | null)[][] = [
    ["Field", "Value"],
    ["Title", log.title ?? ""],
    ["Date", log.date ?? ""],
    ["State", log.state ?? ""],
    ["Structure ID", log.structureId ?? ""],
    ["Bridge ID", log.bridgeId ?? ""],
    ["Photo Prefix", log.photoPrefix ?? ""],
    ["Photo Pad", log.photoPad ?? ""],
  ];
  const infoSheet = XLSX.utils.aoa_to_sheet(infoData);
  infoSheet["!cols"] = [{ wch: 18 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, infoSheet, "Info");

  // ── Sheet 2: Inventory ─────────────────────────────────────────────────────
  const invEntries = entries.filter((e) => (e.entryType ?? "inventory") === "inventory");
  const invData: (string | number)[][] = [
    ["DSO", "Photo Name", "Photo #", "Photo # (End)", "Category", "Description", "Looking", "Location", "Required"],
    ...invEntries.map((e) => [
      e.dso ?? "",
      e.photoName ?? "",
      e.photoNumber ?? "",
      e.photoEndNumber ?? "",
      e.category ?? "",
      e.description ?? "",
      e.looking ?? "",
      e.location ?? "",
      e.isRequired ? "yes" : "no",
    ]),
  ];
  const invSheet = XLSX.utils.aoa_to_sheet(invData);
  invSheet["!cols"] = [{ wch: 6 }, { wch: 30 }, { wch: 10 }, { wch: 14 }, { wch: 22 }, { wch: 50 }, { wch: 18 }, { wch: 18 }, { wch: 9 }];
  XLSX.utils.book_append_sheet(wb, invSheet, "Inventory");

  // ── Sheet 3: Defects ───────────────────────────────────────────────────────
  const defEntries = entries.filter((e) => e.entryType === "defect");
  const defData: (string | number)[][] = [
    ["DSO", "Photo Name", "Photo #", "Photo # (End)", "Category", "Description", "Location", "FUA"],
    ...defEntries.map((e) => [
      e.dso ?? "",
      e.photoName ?? "",
      e.photoNumber ?? "",
      e.photoEndNumber ?? "",
      e.category ?? "",
      e.description ?? "",
      e.location ?? "",
      e.fua ? "yes" : "no",
    ]),
  ];
  const defSheet = XLSX.utils.aoa_to_sheet(defData);
  defSheet["!cols"] = [{ wch: 6 }, { wch: 30 }, { wch: 10 }, { wch: 14 }, { wch: 22 }, { wch: 50 }, { wch: 18 }, { wch: 6 }];
  XLSX.utils.book_append_sheet(wb, defSheet, "Defects");

  const safeName = filenameOverride ?? (log.title ?? "photo-log").replace(/[^a-z0-9_\-]/gi, "_").replace(/_+/g, "_");
  XLSX.writeFile(wb, `${safeName}.xlsx`);
}

// ── Structure export (combined / single) ──────────────────────────────────────

export function exportStructurePhotoLogToXlsx(
  logs: PhotoLog[],
  entries: (PhotoEntry & { _log?: PhotoLog })[],
  structureId: string
): void {
  const wb = XLSX.utils.book_new();
  const multiLog = logs.length > 1;

  // ── Info sheet ─────────────────────────────────────────────────────────────
  const infoHeaders = ["Title", "Date", "State", "Structure ID", "Bridge ID", "Photo Prefix", "Photo Pad", "Team", "Camera"];
  const infoData: (string | number | null)[][] = [
    infoHeaders,
    ...logs.map((l) => [
      l.title ?? "",
      l.date ?? "",
      l.state ?? "",
      l.structureId ?? "",
      l.bridgeId ?? "",
      l.photoPrefix ?? "",
      l.photoPad ?? "",
      l.team ?? "",
      l.camera ?? "",
    ]),
  ];
  const infoSheet = XLSX.utils.aoa_to_sheet(infoData);
  infoSheet["!cols"] = infoHeaders.map(() => ({ wch: 22 }));
  XLSX.utils.book_append_sheet(wb, infoSheet, "Info");

  const sortedEntries = [...entries].sort((a, b) => {
    const dsoA = a.dso ?? 9999;
    const dsoB = b.dso ?? 9999;
    if (dsoA !== dsoB) return dsoA - dsoB;
    return (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
  });

  const logTitle = (e: PhotoEntry & { _log?: PhotoLog }) =>
    e._log?.title ?? logs.find((l) => l.id === (e as Record<string, unknown>).logId)?.title ?? "";

  // ── Inventory sheet ────────────────────────────────────────────────────────
  const invEntries = sortedEntries.filter((e) => (e.entryType ?? "inventory") === "inventory");
  const invHeaders: string[] = [
    ...(multiLog ? ["Log Title"] : []),
    "DSO", "Photo Name", "Photo #", "Photo # (End)", "Category", "Description", "Looking", "Location", "Required",
  ];
  const invData: (string | number)[][] = [
    invHeaders,
    ...invEntries.map((e) => [
      ...(multiLog ? [logTitle(e)] : []),
      e.dso ?? "",
      e.photoName ?? "",
      e.photoNumber ?? "",
      e.photoEndNumber ?? "",
      e.category ?? "",
      e.description ?? "",
      e.looking ?? "",
      e.location ?? "",
      e.isRequired ? "yes" : "no",
    ]),
  ];
  const invSheet = XLSX.utils.aoa_to_sheet(invData);
  invSheet["!cols"] = [
    ...(multiLog ? [{ wch: 30 }] : []),
    { wch: 6 }, { wch: 30 }, { wch: 10 }, { wch: 14 }, { wch: 22 }, { wch: 50 }, { wch: 18 }, { wch: 18 }, { wch: 9 },
  ];
  XLSX.utils.book_append_sheet(wb, invSheet, "Inventory");

  // ── Defects sheet ──────────────────────────────────────────────────────────
  const defEntries = sortedEntries.filter((e) => e.entryType === "defect");
  const defHeaders: string[] = [
    ...(multiLog ? ["Log Title"] : []),
    "DSO", "Photo Name", "Photo #", "Photo # (End)", "Category", "Description", "Location", "FUA",
  ];
  const defData: (string | number)[][] = [
    defHeaders,
    ...defEntries.map((e) => [
      ...(multiLog ? [logTitle(e)] : []),
      e.dso ?? "",
      e.photoName ?? "",
      e.photoNumber ?? "",
      e.photoEndNumber ?? "",
      e.category ?? "",
      e.description ?? "",
      e.location ?? "",
      e.fua ? "yes" : "no",
    ]),
  ];
  const defSheet = XLSX.utils.aoa_to_sheet(defData);
  defSheet["!cols"] = [
    ...(multiLog ? [{ wch: 30 }] : []),
    { wch: 6 }, { wch: 30 }, { wch: 10 }, { wch: 14 }, { wch: 22 }, { wch: 50 }, { wch: 18 }, { wch: 6 },
  ];
  XLSX.utils.book_append_sheet(wb, defSheet, "Defects");

  XLSX.writeFile(wb, `${structureId}-photo-log.xlsx`);
}

// ── Import ────────────────────────────────────────────────────────────────────

export type XlsxParsedRow = ParsedPhotoRow & {
  entryType: "inventory" | "defect";
  category?: string;
  dso?: number;
};

export async function parseXlsxPhotoLog(file: File): Promise<XlsxParsedRow[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const rows: XlsxParsedRow[] = [];

  function parseSheet(sheet: XLSX.WorkSheet | undefined, type: "inventory" | "defect") {
    if (!sheet) return;
    const raw = XLSX.utils.sheet_to_json<any[]>(sheet, { header: 1 }) as any[][];
    if (raw.length < 2) return;
    const header = (raw[0] as string[]).map((h) => String(h ?? "").trim().toLowerCase());
    const col = (name: string) => header.findIndex((h) => h === name || h.startsWith(name.toLowerCase()));
    const iDso = col("dso");
    const iPhoto = col("photo #");
    const iPhotoEnd = col("photo # (end)");
    const iCat = col("category");
    const iDesc = col("description");
    const iLook = col("looking");
    const iLoc = col("location");
    const iFua = col("fua");
    const iReq = col("required");

    for (const row of raw.slice(1)) {
      const desc = String(row[iDesc] ?? "").trim();
      const cat = iCat >= 0 ? String(row[iCat] ?? "").trim() : undefined;
      if (!desc && !cat) continue;
      const dsoRaw = iDso >= 0 ? row[iDso] : undefined;
      const dso = dsoRaw !== undefined && dsoRaw !== "" ? parseInt(String(dsoRaw), 10) || undefined : undefined;
      const fpdFlag = type === "inventory"
        ? String(row[iReq] ?? "").toLowerCase() === "yes"
        : String(row[iFua] ?? "").toLowerCase() === "yes";
      rows.push({
        entryType: type,
        dso,
        photoNumber: iPhoto >= 0 ? String(row[iPhoto] ?? "").trim() : "",
        photoEndNumber: iPhotoEnd >= 0 ? String(row[iPhotoEnd] ?? "").trim() || undefined : undefined,
        category: cat || undefined,
        description: desc,
        looking: iLook >= 0 ? String(row[iLook] ?? "").trim() : "",
        location: iLoc >= 0 ? String(row[iLoc] ?? "").trim() : "",
        fpdFlag,
      });
    }
  }

  parseSheet(wb.Sheets["Inventory"], "inventory");
  parseSheet(wb.Sheets["Defects"], "defect");

  if (rows.length === 0) {
    throw new Error("No entries found. Make sure the file has an Inventory or Defects sheet.");
  }
  return rows;
}

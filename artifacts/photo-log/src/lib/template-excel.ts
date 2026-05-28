import * as XLSX from "xlsx";
import type { ColumnVisibility } from "./template-store";

export interface ExportableTemplate {
  name: string;
  fuaLabel?: string;
  hiddenColumns?: ColumnVisibility;
  entries: Array<{
    entryType?: "inventory" | "defect";
    category?: string;
    description?: string;
    looking?: string;
    location?: string;
    sortOrder?: number;
    fua?: boolean;
    isRequired?: boolean;
  }>;
}

export interface ImportedTemplate {
  name: string;
  fuaLabel: string;
  hiddenColumns: ColumnVisibility;
  entries: ExportableTemplate["entries"];
}

export function exportTemplateToXlsx(template: ExportableTemplate): void {
  const wb = XLSX.utils.book_new();
  const hc = template.hiddenColumns ?? {};

  // ── Sheet 1: Info ─────────────────────────────────────────────────────────
  const infoData: (string | boolean)[][] = [
    ["Field", "Value"],
    ["Template Name", template.name],
    ["FUA Label", template.fuaLabel ?? "FUA?"],
    ["Hide: FUA column (defects)", hc.defFua ? "yes" : "no"],
    ["Hide: Location column (defects)", hc.defLocation ? "yes" : "no"],
    ["Hide: Looking column (defects)", hc.defLooking ? "yes" : "no"],
    ["Hide: Location column (inventory)", hc.invLocation ? "yes" : "no"],
    ["Hide: Looking column (inventory)", hc.invLooking ? "yes" : "no"],
    ["Hide: Photo # (End) column", hc.photoEnd ? "yes" : "no"],
  ];
  const infoSheet = XLSX.utils.aoa_to_sheet(infoData);
  infoSheet["!cols"] = [{ wch: 38 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, infoSheet, "Info");

  // ── Sheet 2: Inventory ────────────────────────────────────────────────────
  const invEntries = template.entries.filter((e) => (e.entryType ?? "inventory") === "inventory");
  const invData: (string | number | boolean)[][] = [
    ["DSO", "Category", "Description", "Looking", "Location", "Required"],
    ...invEntries.map((e) => [
      e.sortOrder ?? "",
      e.category ?? "",
      e.description ?? "",
      e.looking ?? "",
      e.location ?? "",
      e.isRequired ? "yes" : "no",
    ]),
  ];
  const invSheet = XLSX.utils.aoa_to_sheet(invData);
  invSheet["!cols"] = [{ wch: 6 }, { wch: 22 }, { wch: 45 }, { wch: 18 }, { wch: 18 }, { wch: 9 }];
  XLSX.utils.book_append_sheet(wb, invSheet, "Inventory");

  // ── Sheet 3: Defects ──────────────────────────────────────────────────────
  const defEntries = template.entries.filter((e) => e.entryType === "defect");
  const defData: (string | number | boolean)[][] = [
    ["DSO", "Category", "Description", "Location", "FUA"],
    ...defEntries.map((e) => [
      e.sortOrder ?? "",
      e.category ?? "",
      e.description ?? "",
      e.location ?? "",
      e.fua ? "yes" : "no",
    ]),
  ];
  const defSheet = XLSX.utils.aoa_to_sheet(defData);
  defSheet["!cols"] = [{ wch: 6 }, { wch: 22 }, { wch: 45 }, { wch: 18 }, { wch: 6 }];
  XLSX.utils.book_append_sheet(wb, defSheet, "Defects");

  const safeName = template.name.replace(/[^a-z0-9_\-]/gi, "_").replace(/_+/g, "_");
  XLSX.writeFile(wb, `template_${safeName}.xlsx`);
}

export async function importTemplateFromXlsx(file: File): Promise<ImportedTemplate> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });

  let name = file.name.replace(/\.[^.]+$/, "").replace(/^template_/i, "").replace(/_/g, " ").trim() || "Imported Template";
  let fuaLabel = "FUA?";
  const hc: ColumnVisibility = {};

  // ── Parse Info sheet ──────────────────────────────────────────────────────
  const infoSheet = wb.Sheets["Info"];
  if (infoSheet) {
    const rows = XLSX.utils.sheet_to_json<string[]>(infoSheet, { header: 1 }) as string[][];
    for (const [field, value] of rows.slice(1)) {
      const v = String(value ?? "").toLowerCase().trim();
      if (field === "Template Name" && value) name = String(value).trim();
      else if (field === "FUA Label" && value) fuaLabel = String(value).trim();
      else if (field === "Hide: FUA column (defects)") hc.defFua = v === "yes";
      else if (field === "Hide: Location column (defects)") hc.defLocation = v === "yes";
      else if (field === "Hide: Looking column (defects)") hc.defLooking = v === "yes";
      else if (field === "Hide: Location column (inventory)") hc.invLocation = v === "yes";
      else if (field === "Hide: Looking column (inventory)") hc.invLooking = v === "yes";
      else if (field === "Hide: Photo # (End) column") hc.photoEnd = v === "yes";
    }
  }

  const entries: ImportedTemplate["entries"] = [];

  // ── Parse Inventory sheet ─────────────────────────────────────────────────
  const invSheet = wb.Sheets["Inventory"];
  if (invSheet) {
    const rows = XLSX.utils.sheet_to_json<any[]>(invSheet, { header: 1 }) as any[][];
    for (const row of rows.slice(1)) {
      const [dso, category, description, looking, location, required] = row;
      if (!String(category ?? "").trim() && !String(description ?? "").trim()) continue;
      entries.push({
        entryType: "inventory",
        sortOrder: dso !== "" && dso != null ? parseInt(String(dso), 10) || undefined : undefined,
        category: String(category ?? "").trim() || undefined,
        description: String(description ?? "").trim() || undefined,
        looking: String(looking ?? "").trim() || undefined,
        location: String(location ?? "").trim() || undefined,
        isRequired: String(required ?? "").toLowerCase() === "yes",
      });
    }
  }

  // ── Parse Defects sheet ───────────────────────────────────────────────────
  const defSheet = wb.Sheets["Defects"];
  if (defSheet) {
    const rows = XLSX.utils.sheet_to_json<any[]>(defSheet, { header: 1 }) as any[][];
    for (const row of rows.slice(1)) {
      const [dso, category, description, location, fua] = row;
      if (!String(category ?? "").trim() && !String(description ?? "").trim()) continue;
      entries.push({
        entryType: "defect",
        sortOrder: dso !== "" && dso != null ? parseInt(String(dso), 10) || undefined : undefined,
        category: String(category ?? "").trim() || undefined,
        description: String(description ?? "").trim() || undefined,
        location: String(location ?? "").trim() || undefined,
        fua: String(fua ?? "").toLowerCase() === "yes",
      });
    }
  }

  return { name, fuaLabel, hiddenColumns: hc, entries };
}

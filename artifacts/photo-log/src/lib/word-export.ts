import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";

// ── OOXML building blocks ──────────────────────────────────────────────────────

const CONTENT_TYPES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>
</Types>`;

const PACKAGE_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

const DOCUMENT_RELS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>
</Relationships>`;

const SETTINGS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:defaultTabStop w:val="720"/>
</w:settings>`;

// ── Helper: wrap text in a styled paragraph ────────────────────────────────────

function para(text: string, opts: { bold?: boolean; size?: number; italic?: boolean; spacing?: number } = {}): string {
  const rpr = [
    opts.bold ? "<w:b/>" : "",
    opts.italic ? "<w:i/>" : "",
    opts.size ? `<w:sz w:val="${opts.size}"/><w:szCs w:val="${opts.size}"/>` : "",
  ].join("");
  const ppr = opts.spacing
    ? `<w:pPr><w:spacing w:after="${opts.spacing}"/></w:pPr>`
    : "";
  const run = `<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ""}<w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
  return `<w:p>${ppr}${run}</w:p>`;
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function hrPara(): string {
  return `<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="AAAAAA"/></w:pBdr><w:spacing w:after="120"/></w:pPr></w:p>`;
}

function spacer(): string {
  return `<w:p><w:pPr><w:spacing w:after="0"/></w:pPr><w:r><w:t> </w:t></w:r></w:p>`;
}

// ── Sample document.xml ────────────────────────────────────────────────────────

const SAMPLE_DOCUMENT_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${para("BRIDGE PHOTO LOG REPORT", { bold: true, size: 36, spacing: 200 })}
    ${spacer()}

    ${para("=== LOG INFORMATION ===", { bold: true, size: 24, spacing: 80 })}
    ${para("Bridge / Log Title: {title}")}
    ${para("Structure ID: {structureId}")}
    ${para("State: {state}")}
    ${para("Team: {team}")}
    ${para("Inspection Date: {date}")}
    ${para("Export Date: {exportDate}")}
    ${spacer()}

    ${para("=== PHOTO ENTRIES ===", { bold: true, size: 24, spacing: 80 })}
    ${para("(Each block below repeats for every DSO-numbered entry)", { italic: true, size: 18, spacing: 160 })}

    <w:p><w:r><w:t>{#entries}</w:t></w:r></w:p>
    ${para("DSO: {dso}   |   Type: {entryType}   |   Photo #: {photoRange}", { bold: true })}
    ${para("Category: {category}")}
    ${para("Description: {description}")}
    ${para("Looking: {looking}   |   Location: {location}")}
    ${para("FUA: {fua}   |   Repair Category: {repairCategory}   |   Comment Status: {commentStatus}   |   Report Flag: {reportFlag}")}
    ${para("Log: {logTitle}   |   Log Date: {logDate}")}
    ${hrPara()}
    <w:p><w:r><w:t>{/entries}</w:t></w:r></w:p>

    ${spacer()}
    ${para("--- Available variables ---", { italic: true, size: 18 })}
    ${para("Log-level: {title} {structureId} {state} {team} {date} {exportDate}", { italic: true, size: 18 })}
    ${para("Entry-level (inside {#entries}...{/entries}): {dso} {entryType} {photoNumber} {photoEndNumber} {photoRange} {category} {description} {looking} {location} {fua} {repairCategory} {commentStatus} {reportFlag} {logTitle} {logDate}", { italic: true, size: 18 })}

    <w:sectPr/>
  </w:body>
</w:document>`;

// ── Build the sample docx ──────────────────────────────────────────────────────

export function buildSampleDocxBase64(): string {
  const zip = new PizZip();
  zip.file("[Content_Types].xml", CONTENT_TYPES_XML);
  zip.file("_rels/.rels", PACKAGE_RELS_XML);
  zip.file("word/document.xml", SAMPLE_DOCUMENT_XML);
  zip.file("word/_rels/document.xml.rels", DOCUMENT_RELS_XML);
  zip.file("word/settings.xml", SETTINGS_XML);
  return zip.generate({ type: "base64" });
}

// ── Download helpers ───────────────────────────────────────────────────────────

function downloadBase64Docx(base64: string, filename: string): void {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const blob = new Blob([bytes], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadSampleWordTemplate(templateName: string): void {
  const base64 = buildSampleDocxBase64();
  const safe = templateName.replace(/[^a-z0-9_-]/gi, "-").toLowerCase();
  downloadBase64Docx(base64, `${safe}-word-template-sample.docx`);
}

// ── Export data types ──────────────────────────────────────────────────────────

export interface WordExportEntry {
  dso: string;
  entryType: string;
  photoNumber: string;
  photoEndNumber: string;
  photoRange: string;
  category: string;
  description: string;
  looking: string;
  location: string;
  fua: string;
  repairCategory: string;
  commentStatus: string;
  reportFlag: string;
  logTitle: string;
  logDate: string;
}

export interface WordExportData {
  title: string;
  structureId: string;
  state: string;
  team: string;
  date: string;
  exportDate: string;
  entries: WordExportEntry[];
}

// ── Fill template and download ─────────────────────────────────────────────────

export function exportPhotoLogWord(
  templateBase64: string | null,
  data: WordExportData,
  filename: string
): void {
  const docxBase64 = templateBase64 ?? buildSampleDocxBase64();

  const binary = atob(docxBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

  const zip = new PizZip(bytes);
  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
  });

  doc.render(data);

  const out = doc.getZip().generate({ type: "base64" });
  downloadBase64Docx(out, filename);
}

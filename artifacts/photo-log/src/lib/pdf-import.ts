import { GlobalWorkerOptions, getDocument, version } from "pdfjs-dist";
import type { TextItem } from "pdfjs-dist/types/src/display/api";
import workerSrc from "pdfjs-dist/build/pdf.worker.min.mjs?url";

GlobalWorkerOptions.workerSrc = workerSrc;

export interface ParsedPhotoRow {
  photoNumber: string;
  location: string;
  looking: string;
  description: string;
  fpdFlag: boolean;
}

interface RawItem {
  str: string;
  x: number;
  y: number;
}

interface ColBounds {
  headerY: number;
  photoMaxX: number;
  locationMaxX: number;
  lookingMaxX: number;
}

function detectCols(items: RawItem[]): ColBounds | null {
  const loc = items.find((i) => /^location$/i.test(i.str));
  const look = items.find((i) => /^looking$/i.test(i.str));
  const desc = items.find((i) => /^description$/i.test(i.str));
  if (!loc || !look || !desc) return null;
  return {
    headerY: loc.y,
    photoMaxX: loc.x - 4,
    locationMaxX: look.x - 4,
    lookingMaxX: desc.x - 4,
  };
}

function groupRows(items: RawItem[], tol = 3): RawItem[][] {
  const map = new Map<number, RawItem[]>();
  for (const item of items) {
    const key = Math.round(item.y / tol) * tol;
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(item);
  }
  return [...map.entries()]
    .sort(([a], [b]) => b - a)
    .map(([, row]) => row);
}

function colText(items: RawItem[]): string {
  return items
    .sort((a, b) => a.x - b.x)
    .map((i) => i.str)
    .join(" ")
    .trim();
}

export async function parsePdfPhotoLog(file: File): Promise<ParsedPhotoRow[]> {
  const buffer = await file.arrayBuffer();
  const pdf = await getDocument({ data: buffer }).promise;
  const result: ParsedPhotoRow[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();

    const items: RawItem[] = content.items
      .filter((it): it is TextItem => "str" in it && !!it.str.trim())
      .map((it) => ({
        str: it.str.trim(),
        x: it.transform[4],
        y: it.transform[5],
      }));

    if (!items.length) continue;

    const cols = detectCols(items);
    if (!cols) continue;

    const dataItems = items.filter((i) => i.y < cols.headerY - 2);
    const rows = groupRows(dataItems);

    for (const row of rows) {
      const photoItems = row.filter((i) => i.x <= cols.photoMaxX);
      const locItems = row.filter(
        (i) => i.x > cols.photoMaxX && i.x <= cols.locationMaxX
      );
      const lookItems = row.filter(
        (i) => i.x > cols.locationMaxX && i.x <= cols.lookingMaxX
      );
      const descItems = row.filter((i) => i.x > cols.lookingMaxX);

      const fpdFlag = descItems.some(
        (i) => i.str.includes("★") || i.str === "*"
      );

      const photoNumber = photoItems
        .sort((a, b) => a.x - b.x)
        .map((i) => i.str)
        .join("")
        .replace(/\s/g, "");
      const location = colText(locItems);
      const looking = colText(lookItems);
      const description = descItems
        .sort((a, b) => a.x - b.x)
        .filter((i) => i.str !== "★" && i.str !== "*")
        .map((i) => i.str)
        .join(" ")
        .trim();

      if (!photoNumber && !location && !looking && !description) continue;
      result.push({ photoNumber, location, looking, description, fpdFlag });
    }
  }

  return result;
}

export function normalizeDesc(s: string): string {
  return s
    .toLowerCase()
    .trim()
    .replace(/:$/, "")
    .replace(/\s+/g, " ");
}

void version; // keep import used

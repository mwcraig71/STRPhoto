import { GlobalWorkerOptions, getDocument, version } from "pdfjs-dist";
import type { TextItem } from "pdfjs-dist/types/src/display/api";
import workerSrc from "pdfjs-dist/build/pdf.worker.min.mjs?url";

GlobalWorkerOptions.workerSrc = workerSrc;

export interface ParsedPhotoRow {
  photoNumber: string;
  photoEndNumber?: string;
  location: string;
  looking: string;
  description: string;
  fpdFlag: boolean;
  /** Optional — populated by Excel import, not PDF import */
  category?: string;
  /** Optional — populated by Excel import, not PDF import */
  dso?: number;
}

interface RawItem {
  str: string;
  x: number;
  y: number;
  isCheckbox?: boolean;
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

function groupRows(items: RawItem[], tol = 5): RawItem[][] {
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

function buildRow(
  row: RawItem[],
  cols: ColBounds
): ParsedPhotoRow {
  const photoItems = row.filter((i) => i.x <= cols.photoMaxX);
  const locItems = row.filter(
    (i) => i.x > cols.photoMaxX && i.x <= cols.locationMaxX
  );
  const lookItems = row.filter(
    (i) => i.x > cols.locationMaxX && i.x <= cols.lookingMaxX
  );
  const descAndFpd = row.filter((i) => i.x > cols.lookingMaxX);

  const fpdFlag = descAndFpd.some((i) => i.isCheckbox || i.str === "★");
  let photoNumber = photoItems
    .sort((a, b) => a.x - b.x)
    .map((i) => i.str)
    .join("")
    .replace(/\s/g, "");
  let photoEndNumber: string | undefined;
  const dashIdx = photoNumber.indexOf("-");
  if (dashIdx > 0 && dashIdx < photoNumber.length - 1) {
    const left = photoNumber.slice(0, dashIdx);
    const right = photoNumber.slice(dashIdx + 1);
    if (/^\d+$/.test(left) && /^\d+$/.test(right)) {
      photoNumber = left;
      photoEndNumber = right;
    }
  }
  const location = locItems
    .sort((a, b) => a.x - b.x)
    .map((i) => i.str)
    .join(" ")
    .trim();
  const looking = lookItems
    .sort((a, b) => a.x - b.x)
    .map((i) => i.str)
    .join(" ")
    .trim();
  const description = descAndFpd
    .sort((a, b) => a.x - b.x)
    .filter((i) => !i.isCheckbox && i.str !== "★")
    .map((i) => i.str)
    .join(" ")
    .trim();

  return { photoNumber, ...(photoEndNumber ? { photoEndNumber } : {}), location, looking, description, fpdFlag };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function isChecked(a: any): boolean {
  const v = a.fieldValue;
  return v !== undefined && v !== null && v !== "" && v !== "Off";
}

export async function parsePdfPhotoLog(file: File): Promise<ParsedPhotoRow[]> {
  const buffer = await file.arrayBuffer();
  const pdf = await getDocument({ data: buffer }).promise;
  const result: ParsedPhotoRow[] = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);

    const [content, annotations] = await Promise.all([
      page.getTextContent(),
      page.getAnnotations(),
    ]);

    // Static text items — used for column header detection
    const textItems: RawItem[] = content.items
      .filter((it): it is TextItem => "str" in it && !!it.str.trim())
      .map((it) => ({
        str: it.str.trim(),
        x: it.transform[4],
        y: it.transform[5],
      }));

    if (!textItems.length) continue;

    const cols = detectCols(textItems);
    if (!cols) continue;

    // ── AcroForm / fillable fields ──────────────────────────────────────────
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const widgets = (annotations as any[]).filter(
      (a) => a.subtype === "Widget"
    );

    let dataItems: RawItem[];

    if (widgets.length > 0) {
      // Fillable PDF path: derive data from form field values + positions
      dataItems = widgets.flatMap((a) => {
        const midX = (a.rect[0] + a.rect[2]) / 2;
        const midY = (a.rect[1] + a.rect[3]) / 2;

        if (a.fieldType === "Btn") {
          // Checkbox — only emit an item when checked; mark as FPD
          if (!isChecked(a)) return [];
          return [{ str: "★", x: midX, y: midY, isCheckbox: true }];
        }

        // Text / choice field
        let value: string;
        if (Array.isArray(a.fieldValue)) {
          value = a.fieldValue.join(", ").trim();
        } else {
          value = (a.fieldValue ?? "").toString().trim();
        }
        if (!value) return [];
        return [{ str: value, x: midX, y: midY }];
      });

      // Filter to rows that are below the column header line
      dataItems = dataItems.filter((i) => i.y < cols.headerY - 2);
    } else {
      // Non-fillable PDF path: fall back to raw text content
      dataItems = textItems.filter((i) => i.y < cols.headerY - 2);
    }

    if (!dataItems.length) continue;

    for (const row of groupRows(dataItems)) {
      const parsed = buildRow(row, cols);
      if (!parsed.photoNumber && !parsed.location && !parsed.looking && !parsed.description) {
        continue;
      }
      result.push(parsed);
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

void version;

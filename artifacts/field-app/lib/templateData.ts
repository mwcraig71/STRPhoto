export interface TemplateEntryDef {
  category: string;
  description: string;
  looking?: string;
  location?: string;
  sortOrder: number;
  entryType: "inventory" | "defect";
}

const NC: TemplateEntryDef[] = [
  { category: "Looking From Deck", description: "SA, LN — South Approach", looking: "Looking North", location: "South Approach", sortOrder: 1, entryType: "inventory" },
  { category: "Looking From Deck", description: "WA, LE — West Approach", looking: "Looking East", location: "West Approach", sortOrder: 2, entryType: "inventory" },
  { category: "Looking From Deck", description: "NA, LS — North Approach", looking: "Looking South", location: "North Approach", sortOrder: 3, entryType: "inventory" },
  { category: "Looking From Deck", description: "EA, LW — East Approach", looking: "Looking West", location: "East Approach", sortOrder: 4, entryType: "inventory" },
  { category: "Misc. & Signs", description: "West/North Bridge Rail — Looking Upstream/North or West from Deck", looking: "Looking Upstream", location: "West/North Bridge Rail", sortOrder: 5, entryType: "inventory" },
  { category: "Misc. & Signs", description: "East/South Bridge Rail — Looking Downstream/South or East from Deck", looking: "Looking Downstream", location: "East/South Bridge Rail", sortOrder: 6, entryType: "inventory" },
  { category: "Misc. & Signs", description: "Bridge Plaque or #", location: "Bridge Plaque", sortOrder: 7, entryType: "inventory" },
  { category: "Misc. & Signs", description: "Posting Sign", location: "Posting Sign", sortOrder: 8, entryType: "inventory" },
  { category: "Misc. & Signs", description: "Snooper / Platform", location: "Snooper/Platform", sortOrder: 9, entryType: "inventory" },
  { category: "Misc. & Signs", description: "Deck Drain", location: "Deck", sortOrder: 10, entryType: "inventory" },
  { category: "Misc. & Signs", description: "Narrow / One Lane BR Sign (West/North)", location: "West/North", sortOrder: 11, entryType: "inventory" },
  { category: "Misc. & Signs", description: "Narrow / One Lane BR Sign (East/South)", location: "East/South", sortOrder: 12, entryType: "inventory" },
  { category: "Deck and Joints", description: "Approach Slab & Joint / End", location: "Approach Slab", sortOrder: 13, entryType: "inventory" },
  { category: "Deck and Joints", description: "Approach Slab & Joint", location: "Approach Slab", sortOrder: 14, entryType: "inventory" },
  { category: "Deck and Joints", description: "Bridge Deck / AWS", location: "Bridge Deck", sortOrder: 15, entryType: "inventory" },
  { category: "Deck and Joints", description: "WS / Joint over EB1", location: "EB1", sortOrder: 16, entryType: "inventory" },
  { category: "Deck and Joints", description: "WS / Joint over B1", location: "B1", sortOrder: 17, entryType: "inventory" },
  { category: "Deck and Joints", description: "WS / Joint over B2", location: "B2", sortOrder: 18, entryType: "inventory" },
  { category: "Deck and Joints", description: "WS / Joint over B3", location: "B3", sortOrder: 19, entryType: "inventory" },
  { category: "Deck and Joints", description: "WS / Joint over EB2", location: "EB2", sortOrder: 20, entryType: "inventory" },
  { category: "Guard Rail", description: "SW Guard Rail ATM", location: "SW Guard Rail", sortOrder: 21, entryType: "inventory" },
  { category: "Guard Rail", description: "SW Guard Rail & Post Spacing", location: "SW Guard Rail", sortOrder: 22, entryType: "inventory" },
  { category: "Guard Rail", description: "SW Guard Rail Term", location: "SW Guard Rail", sortOrder: 23, entryType: "inventory" },
  { category: "Guard Rail", description: "NW Guard Rail ATM", location: "NW Guard Rail", sortOrder: 24, entryType: "inventory" },
  { category: "Guard Rail", description: "NW Guard Rail & Post Spacing", location: "NW Guard Rail", sortOrder: 25, entryType: "inventory" },
  { category: "Guard Rail", description: "NW Guard Rail Term", location: "NW Guard Rail", sortOrder: 26, entryType: "inventory" },
  { category: "Guard Rail", description: "SE Guard Rail ATM", location: "SE Guard Rail", sortOrder: 27, entryType: "inventory" },
  { category: "Guard Rail", description: "SE Guard Rail & Post Spacing", location: "SE Guard Rail", sortOrder: 28, entryType: "inventory" },
  { category: "Guard Rail", description: "SE Guard Rail Term", location: "SE Guard Rail", sortOrder: 29, entryType: "inventory" },
  { category: "Guard Rail", description: "NE Guard Rail ATM", location: "NE Guard Rail", sortOrder: 30, entryType: "inventory" },
  { category: "Guard Rail", description: "NE Guard Rail & Post Spacing", location: "NE Guard Rail", sortOrder: 31, entryType: "inventory" },
  { category: "Guard Rail", description: "NE Guard Rail Term", location: "NE Guard Rail", sortOrder: 32, entryType: "inventory" },
  { category: "Profiles / Lookings Thru", description: "West or North / Upstream Profile", looking: "Looking Upstream", location: "West/North Profile", sortOrder: 33, entryType: "inventory" },
  { category: "Profiles / Lookings Thru", description: "East or South / Downstream Profile", looking: "Looking Downstream", location: "East/South Profile", sortOrder: 34, entryType: "inventory" },
  { category: "Profiles / Lookings Thru", description: "Str Underview — Looking Upstream", looking: "Looking Upstream", location: "Structure Underview", sortOrder: 35, entryType: "inventory" },
  { category: "Profiles / Lookings Thru", description: "Str Underview — Looking Downstream", looking: "Looking Downstream", location: "Structure Underview", sortOrder: 36, entryType: "inventory" },
  { category: "Superstructure", description: "Underside of Deck / Slabs", location: "Deck Underside", sortOrder: 37, entryType: "inventory" },
  { category: "Superstructure", description: "Int Diaphragm (INTD DPHR)", location: "Interior Diaphragm", sortOrder: 38, entryType: "inventory" },
  { category: "Superstructure", description: "End Diaphragm (END DPHR)", location: "End Diaphragm", sortOrder: 39, entryType: "inventory" },
  { category: "Superstructure", description: "End Bearing ASB (EBA)", location: "End Bearing", sortOrder: 40, entryType: "inventory" },
  { category: "Superstructure", description: "Int Bearing ASB (IBA)", location: "Interior Bearing", sortOrder: 41, entryType: "inventory" },
  { category: "Superstructure", description: "Bridge Rail ATM to BM", location: "Bridge Rail", sortOrder: 42, entryType: "inventory" },
  { category: "Superstructure", description: "Splice / Connection", location: "Splice", sortOrder: 43, entryType: "inventory" },
  { category: "Superstructure", description: "BOB 1 (or SOB)", location: "BOB 1", sortOrder: 44, entryType: "inventory" },
  { category: "Superstructure", description: "BOB 2", location: "BOB 2", sortOrder: 45, entryType: "inventory" },
  { category: "Superstructure", description: "BOB 3", location: "BOB 3", sortOrder: 46, entryType: "inventory" },
  { category: "Superstructure", description: "BOB 4", location: "BOB 4", sortOrder: 47, entryType: "inventory" },
  { category: "Superstructure", description: "BOB 5", location: "BOB 5", sortOrder: 48, entryType: "inventory" },
  { category: "Superstructure", description: "BOB 6", location: "BOB 6", sortOrder: 49, entryType: "inventory" },
  { category: "Wings", description: "SW Wingwall (SW WW)", location: "SW Wingwall", sortOrder: 50, entryType: "inventory" },
  { category: "Wings", description: "SE Wingwall (SE WW)", location: "SE Wingwall", sortOrder: 51, entryType: "inventory" },
  { category: "Wings", description: "NW Wingwall (NW WW)", location: "NW Wingwall", sortOrder: 52, entryType: "inventory" },
  { category: "Wings", description: "NE Wingwall (NE WW)", location: "NE Wingwall", sortOrder: 53, entryType: "inventory" },
  { category: "Bents", description: "EB1 (w/ SPR)", location: "EB1", sortOrder: 54, entryType: "inventory" },
  { category: "Bents", description: "B1", location: "B1", sortOrder: 55, entryType: "inventory" },
  { category: "Bents", description: "B2", location: "B2", sortOrder: 56, entryType: "inventory" },
  { category: "Bents", description: "B3", location: "B3", sortOrder: 57, entryType: "inventory" },
  { category: "Bents", description: "B4", location: "B4", sortOrder: 58, entryType: "inventory" },
  { category: "Bents", description: "B5", location: "B5", sortOrder: 59, entryType: "inventory" },
  { category: "Bents", description: "B6", location: "B6", sortOrder: 60, entryType: "inventory" },
  { category: "Bents", description: "EB2 (w/ SPR)", location: "EB2", sortOrder: 61, entryType: "inventory" },
  { category: "Other", description: "Ladder on Bent (LOB)", location: "Bent", sortOrder: 62, entryType: "inventory" },
  { category: "Other", description: "Utilities", location: "Utilities", sortOrder: 63, entryType: "inventory" },
  { category: "Other", description: "Vertical Clearance Sign", location: "Vertical Clearance", sortOrder: 64, entryType: "inventory" },
];

const TX: TemplateEntryDef[] = [
  { category: "Roadway View", description: "Roadway view, looking", sortOrder: 1, entryType: "inventory" },
  { category: "Elevation View", description: "XXXX bridge elevation, looking", sortOrder: 2, entryType: "inventory" },
  { category: "Superstructure", description: "Underside of", sortOrder: 3, entryType: "inventory" },
  { category: "Stream Under View", description: "Channel under view in Span X, looking XXX", sortOrder: 4, entryType: "inventory" },
  { category: "Roadway Underview", description: "Under View", sortOrder: 5, entryType: "inventory" },
  { category: "Upstream View", description: "Upstream channel, looking XXX.", sortOrder: 8, entryType: "inventory" },
  { category: "Downstream View", description: "Downstream channel, looking XXX.", sortOrder: 9, entryType: "inventory" },
  { category: "Load Posting Sign", description: "Load Posting Sign", sortOrder: 16, entryType: "inventory" },
  { category: "Load Posting Sign", description: "Load Posting Sign", sortOrder: 17, entryType: "inventory" },
];

const TX_NSTM: TemplateEntryDef[] = [
  { category: "", description: "Roadway View 1:", sortOrder: 1, entryType: "inventory" },
  { category: "", description: "Roadway View 2:", sortOrder: 2, entryType: "inventory" },
  { category: "", description: "Load Posting Sign 1:", sortOrder: 3, entryType: "inventory" },
  { category: "", description: "Load Posting Sign 2:", sortOrder: 4, entryType: "inventory" },
  { category: "", description: "Advanced Load Posting Sign 1:", sortOrder: 5, entryType: "inventory" },
  { category: "", description: "Advanced Load Posting Sign 2:", sortOrder: 6, entryType: "inventory" },
  { category: "", description: "Elevation View 1:", sortOrder: 7, entryType: "inventory" },
  { category: "", description: "Elevation View 2:", sortOrder: 8, entryType: "inventory" },
  { category: "", description: "Superstructure Underside View (Type 1):", sortOrder: 9, entryType: "inventory" },
  { category: "", description: "Superstructure Underside View (Type 2):", sortOrder: 10, entryType: "inventory" },
  { category: "", description: "Superstructure Underside View (Type 3):", sortOrder: 11, entryType: "inventory" },
  { category: "", description: "Fracture Critical Bent Cap Elevation: Bent #", looking: "North", sortOrder: 12, entryType: "inventory" },
  { category: "", description: "Fracture Critical Bent Cap Elevation: Bent #", looking: "North", sortOrder: 13, entryType: "inventory" },
  { category: "", description: "Fracture Critical Bent Cap Elevation: Bent #", sortOrder: 14, entryType: "inventory" },
  { category: "", description: "", sortOrder: 15, entryType: "inventory" },
  { category: "", description: "", sortOrder: 16, entryType: "inventory" },
  { category: "", description: "", sortOrder: 17, entryType: "inventory" },
  { category: "", description: "", sortOrder: 18, entryType: "inventory" },
  { category: "", description: "", sortOrder: 19, entryType: "inventory" },
  { category: "", description: "", sortOrder: 20, entryType: "inventory" },
];

const SC: TemplateEntryDef[] = [
  { category: "Posting Signs",       description: "",                                      sortOrder: 1,  entryType: "inventory" },
  { category: "Approaches",          description: "XXXXX Approach",                        sortOrder: 2,  entryType: "inventory" },
  { category: "Approaches",          description: "XXXXX Approach",                        sortOrder: 3,  entryType: "inventory" },
  { category: "Approaches",          description: "Backstation (XXXXX Approach Looking)",  sortOrder: 4,  entryType: "inventory" },
  { category: "Approaches",          description: "Upstation (XXXXX Approach Looking)",    sortOrder: 5,  entryType: "inventory" },
  { category: "Profiles",            description: "West Profile Looking East",             sortOrder: 6,  entryType: "inventory" },
  { category: "Profiles",            description: "East Profile Looking West",             sortOrder: 7,  entryType: "inventory" },
  { category: "Feature Intersected", description: "Feature Intersected (Looking XXXX)",   sortOrder: 8,  entryType: "inventory" },
  { category: "Feature Intersected", description: "Feature Intersected (Looking XXXX)",   sortOrder: 9,  entryType: "inventory" },
  { category: "Asset ID Plaque",     description: "Asset ID Plaque at Bent 1 (XX Corner)",sortOrder: 10, entryType: "inventory" },
  { category: "Roadside Hardware",   description: "Typical Bridge Railing",               sortOrder: 11, entryType: "inventory" },
  { category: "Roadside Hardware",   description: "Typical Railing Transition",           sortOrder: 12, entryType: "inventory" },
  { category: "Top of Deck",         description: "Concrete Bridge Deck",                 sortOrder: 13, entryType: "inventory" },
  { category: "Joints",              description: "Typical",                              sortOrder: 14, entryType: "inventory" },
  { category: "Superstructure",      description: "Typical Superstructure (Span 1 Shown)",sortOrder: 15, entryType: "inventory" },
  { category: "Bearings",            description: "",                                     sortOrder: 16, entryType: "inventory" },
  { category: "Substructure",        description: "Typical End Bent",                     sortOrder: 17, entryType: "inventory" },
  { category: "Substructure",        description: "Typical Interior Bent",                sortOrder: 18, entryType: "inventory" },
  { category: "Deck",                description: "",                                     sortOrder: 19, entryType: "defect" },
  { category: "Beams",               description: "",                                     sortOrder: 20, entryType: "defect" },
  { category: "Piles/Columns",       description: "",                                     sortOrder: 21, entryType: "defect" },
  { category: "Pier Caps",           description: "",                                     sortOrder: 22, entryType: "defect" },
  { category: "Bearings",            description: "",                                     sortOrder: 23, entryType: "defect" },
  { category: "Joints",              description: "",                                     sortOrder: 24, entryType: "defect" },
  { category: "Railings",            description: "",                                     sortOrder: 25, entryType: "defect" },
];

export const TEMPLATE_ENTRIES: Record<string, TemplateEntryDef[]> = {
  NC,
  TX,
  "TX-NSTM": TX_NSTM,
  SC,
};

export const TEMPLATE_OPTIONS = [
  { id: "NC",      label: "NCDOT" },
  { id: "TX",      label: "TxDOT" },
  { id: "TX-NSTM", label: "TxDOT NSTM" },
  { id: "SC",      label: "SCDOT" },
] as const;

// ── Stations-ahead direction substitution ─────────────────────────────────────
type CardinalDir = "North" | "East" | "South" | "West";
const VALID_DIRS = new Set<string>(["North", "East", "South", "West"]);
const OPPOSITE: Record<CardinalDir, CardinalDir> = { North:"South", South:"North", East:"West", West:"East" };
const CW90: Record<CardinalDir, CardinalDir>     = { North:"East",  East:"South",  South:"West",  West:"North" };
const CCW90: Record<CardinalDir, CardinalDir>    = { North:"West",  West:"South",  South:"East",  East:"North" };

/**
 * Resolve XXXXX / XXXX / XXXXXX placeholders in template entry descriptions
 * and looking fields based on the chosen stations-ahead direction.
 *
 * Rules (any template with these placeholder patterns):
 *   1st "XXXXX Approach"                        → same as SA
 *   2nd "XXXXX Approach"                        → opposite of SA
 *   "Upstation (XXXXX Approach Looking)"         → same as SA
 *   "Backstation (XXXXX Approach Looking)"       → opposite of SA
 *   1st "Feature Intersected (Looking XXXX)"    → 90° CW from SA
 *   2nd "Feature Intersected (Looking XXXX)"    → 270° CW from SA
 *   1st desc containing XXXXXX + "approach"     → same as SA
 *   2nd desc containing XXXXXX + "approach"     → opposite of SA
 *   1st desc containing XXXXXX + "elevation"    → 90° CW from SA (perpendicular)
 *   2nd desc containing XXXXXX + "elevation"    → 270° CW from SA (perpendicular)
 */
export function applyStationsAhead(
  entries: TemplateEntryDef[],
  stationsAhead: string | null | undefined,
): TemplateEntryDef[] {
  if (!stationsAhead || !VALID_DIRS.has(stationsAhead)) return entries;
  const sa = stationsAhead as CardinalDir;

  let approachCount   = 0;
  let featureCount    = 0;
  let approachXXCount = 0; // XXXXXX...approach pattern
  let elevationCount  = 0; // XXXXXX...elevation pattern

  return entries.map((e) => {
    const desc = e.description ?? "";

    if (desc === "XXXXX Approach") {
      approachCount++;
      const dir = approachCount === 1 ? sa : OPPOSITE[sa];
      return { ...e, description: `${dir} Approach`, looking: `Looking ${dir}` };
    }

    if (/Upstation.*XXXXX/i.test(desc)) {
      return { ...e, description: desc.replace(/XXXXX/g, sa), looking: `Looking ${sa}` };
    }

    if (/Backstation.*XXXXX/i.test(desc)) {
      const dir = OPPOSITE[sa];
      return { ...e, description: desc.replace(/XXXXX/g, dir), looking: `Looking ${dir}` };
    }

    if (/Feature Intersected.*XXXX/i.test(desc)) {
      featureCount++;
      const dir = featureCount === 1 ? CW90[sa] : CCW90[sa];
      return { ...e, description: desc.replace(/XXXX/g, dir), looking: `Looking ${dir}` };
    }

    // 6-X patterns used in templates like Oklahoma:
    //   "the XXXXXX approach ..."  → along the station axis (SA / OPPOSITE)
    if (/XXXXXX/.test(desc) && /approach/i.test(desc)) {
      approachXXCount++;
      const dir = approachXXCount === 1 ? sa : OPPOSITE[sa];
      const newLooking = e.looking?.replace(/XXXXXX/g, dir) ?? e.looking;
      return { ...e, description: desc.replace(/XXXXXX/g, dir), looking: newLooking };
    }

    //   "the XXXXXX bridge elevation" → perpendicular to station axis (CW90 / CCW90)
    if (/XXXXXX/.test(desc) && /elevation/i.test(desc)) {
      elevationCount++;
      const dir = elevationCount === 1 ? CW90[sa] : CCW90[sa];
      const newLooking = e.looking?.replace(/XXXXXX/g, dir) ?? e.looking;
      return { ...e, description: desc.replace(/XXXXXX/g, dir), looking: newLooking };
    }

    return e;
  });
}

/**
 * Return the unique, ordered category names for a given template + entry type.
 * Empty-string categories are excluded. Returns [] when the template is unknown.
 */
export function getTemplateCategories(
  templateId: string | null | undefined,
  entryType: "inventory" | "defect" | string
): string[] {
  const entries = TEMPLATE_ENTRIES[templateId ?? ""] ?? [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const e of entries) {
    const cat = e.category.trim();
    if (cat && e.entryType === entryType && !seen.has(cat)) {
      seen.add(cat);
      result.push(cat);
    }
  }
  return result;
}

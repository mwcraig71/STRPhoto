export interface NcTemplateEntry {
  category: string;
  description: string;
  looking?: string;
  location?: string;
  sortOrder?: number;
  entryType?: "inventory" | "defect";
  fua?: boolean;
  isRequired?: boolean;
}

export const NC_TEMPLATE: NcTemplateEntry[] = [
  // Looking From Deck (Top Side)
  { category: "Looking From Deck", description: "SA, LN — South Approach", looking: "Looking North", location: "South Approach" },
  { category: "Looking From Deck", description: "WA, LE — West Approach", looking: "Looking East", location: "West Approach" },
  { category: "Looking From Deck", description: "NA, LS — North Approach", looking: "Looking South", location: "North Approach" },
  { category: "Looking From Deck", description: "EA, LW — East Approach", looking: "Looking West", location: "East Approach" },

  // Misc. & Signs
  { category: "Misc. & Signs", description: "West/North Bridge Rail — Looking Upstream/North or West from Deck", looking: "Looking Upstream", location: "West/North Bridge Rail" },
  { category: "Misc. & Signs", description: "East/South Bridge Rail — Looking Downstream/South or East from Deck", looking: "Looking Downstream", location: "East/South Bridge Rail" },
  { category: "Misc. & Signs", description: "Bridge Plaque or #", location: "Bridge Plaque" },
  { category: "Misc. & Signs", description: "Posting Sign", location: "Posting Sign" },
  { category: "Misc. & Signs", description: "Snooper / Platform", location: "Snooper/Platform" },
  { category: "Misc. & Signs", description: "Deck Drain", location: "Deck" },
  { category: "Misc. & Signs", description: "Narrow / One Lane BR Sign (West/North)", location: "West/North" },
  { category: "Misc. & Signs", description: "Narrow / One Lane BR Sign (East/South)", location: "East/South" },

  // Deck and Joints
  { category: "Deck and Joints", description: "Approach Slab & Joint / End", location: "Approach Slab" },
  { category: "Deck and Joints", description: "Approach Slab & Joint", location: "Approach Slab" },
  { category: "Deck and Joints", description: "Bridge Deck / AWS", location: "Bridge Deck" },
  { category: "Deck and Joints", description: "WS / Joint over EB1", location: "EB1" },
  { category: "Deck and Joints", description: "WS / Joint over B1", location: "B1" },
  { category: "Deck and Joints", description: "WS / Joint over B2", location: "B2" },
  { category: "Deck and Joints", description: "WS / Joint over B3", location: "B3" },
  { category: "Deck and Joints", description: "WS / Joint over B4", location: "B4" },
  { category: "Deck and Joints", description: "WS / Joint over B5", location: "B5" },
  { category: "Deck and Joints", description: "WS / Joint over B6", location: "B6" },
  { category: "Deck and Joints", description: "WS / Joint over EB2", location: "EB2" },

  // Guard Rail
  { category: "Guard Rail", description: "SW Guard Rail ATM", location: "SW Guard Rail" },
  { category: "Guard Rail", description: "SW Guard Rail & Post Spacing", location: "SW Guard Rail" },
  { category: "Guard Rail", description: "SW Guard Rail Term", location: "SW Guard Rail" },
  { category: "Guard Rail", description: "NW Guard Rail ATM", location: "NW Guard Rail" },
  { category: "Guard Rail", description: "NW Guard Rail & Post Spacing", location: "NW Guard Rail" },
  { category: "Guard Rail", description: "NW Guard Rail Term", location: "NW Guard Rail" },
  { category: "Guard Rail", description: "SE Guard Rail ATM", location: "SE Guard Rail" },
  { category: "Guard Rail", description: "SE Guard Rail & Post Spacing", location: "SE Guard Rail" },
  { category: "Guard Rail", description: "SE Guard Rail Term", location: "SE Guard Rail" },
  { category: "Guard Rail", description: "NE Guard Rail ATM", location: "NE Guard Rail" },
  { category: "Guard Rail", description: "NE Guard Rail & Post Spacing", location: "NE Guard Rail" },
  { category: "Guard Rail", description: "NE Guard Rail Term", location: "NE Guard Rail" },

  // Profiles / Lookings Thru
  { category: "Profiles / Lookings Thru", description: "West or North / Upstream Profile", looking: "Looking Upstream", location: "West/North Profile" },
  { category: "Profiles / Lookings Thru", description: "East or South / Downstream Profile", looking: "Looking Downstream", location: "East/South Profile" },
  { category: "Profiles / Lookings Thru", description: "Str Underview — Looking Upstream", looking: "Looking Upstream", location: "Structure Underview" },
  { category: "Profiles / Lookings Thru", description: "Str Underview — Looking Downstream", looking: "Looking Downstream", location: "Structure Underview" },

  // Superstructure
  { category: "Superstructure", description: "Underside of Deck / Slabs", location: "Deck Underside" },
  { category: "Superstructure", description: "Int Diaphragm (INTD DPHR)", location: "Interior Diaphragm" },
  { category: "Superstructure", description: "End Diaphragm (END DPHR)", location: "End Diaphragm" },
  { category: "Superstructure", description: "End Bearing ASB (EBA)", location: "End Bearing" },
  { category: "Superstructure", description: "Int Bearing ASB (IBA)", location: "Interior Bearing" },
  { category: "Superstructure", description: "Bridge Rail ATM to BM", location: "Bridge Rail" },
  { category: "Superstructure", description: "Splice / Connection", location: "Splice" },
  { category: "Superstructure", description: "BOB 1 (or SOB)", location: "BOB 1" },
  { category: "Superstructure", description: "BOB 2", location: "BOB 2" },
  { category: "Superstructure", description: "BOB 3", location: "BOB 3" },
  { category: "Superstructure", description: "BOB 4", location: "BOB 4" },
  { category: "Superstructure", description: "BOB 5", location: "BOB 5" },
  { category: "Superstructure", description: "BOB 6", location: "BOB 6" },

  // Wings
  { category: "Wings", description: "SW Wingwall (SW WW)", location: "SW Wingwall" },
  { category: "Wings", description: "SE Wingwall (SE WW)", location: "SE Wingwall" },
  { category: "Wings", description: "NW Wingwall (NW WW)", location: "NW Wingwall" },
  { category: "Wings", description: "NE Wingwall (NE WW)", location: "NE Wingwall" },

  // Bents
  { category: "Bents", description: "EB1 (w/ SPR)", location: "EB1" },
  { category: "Bents", description: "B1", location: "B1" },
  { category: "Bents", description: "B2", location: "B2" },
  { category: "Bents", description: "B3", location: "B3" },
  { category: "Bents", description: "B4", location: "B4" },
  { category: "Bents", description: "B5", location: "B5" },
  { category: "Bents", description: "B6", location: "B6" },
  { category: "Bents", description: "EB2 (w/ SPR)", location: "EB2" },

  // Other
  { category: "Other", description: "Ladder on Bent (LOB)", location: "Bent" },
  { category: "Other", description: "Utilities", location: "Utilities" },
  { category: "Other", description: "Vertical Clearance Sign", location: "Vertical Clearance" },
];

export const TX_TEMPLATE: NcTemplateEntry[] = [
  { category: "Roadway View", description: "Roadway view, looking", sortOrder: 1 },
  { category: "Load Posting Sign", description: "Load Posting Sign", sortOrder: 16 },
  { category: "Load Posting Sign", description: "Load Posting Sign", sortOrder: 16 },
  { category: "Upstream View", description: "Upstream channel, looking XXX.", sortOrder: 8 },
  { category: "Downstream View", description: "Downstream channel, looking XXX.", sortOrder: 9 },
  { category: "Roadway Underview", description: "Under View", sortOrder: 5 },
  { category: "Elevation View", description: "XXXX bridge elevation, looking", sortOrder: 2 },
  { category: "Superstructure", description: "Underside of", sortOrder: 3 },
  { category: "Stream Under View", description: "Channel under view in Span X, looking XXX", sortOrder: 4 },
];

export const TX_NSTM_TEMPLATE: NcTemplateEntry[] = [
  { category: "", description: "Roadway View 1:", sortOrder: 1 },
  { category: "", description: "Load Posting Sign 1:", sortOrder: 3 },
  { category: "", description: "Advanced Load Posting Sign 1:", sortOrder: 5 },
  { category: "", description: "Roadway View 2:", sortOrder: 2 },
  { category: "", description: "Load Posting Sign 2:", sortOrder: 4 },
  { category: "", description: "Advanced Load Posting Sign 2:", sortOrder: 6 },
  { category: "", description: "Elevation View 1:", sortOrder: 7 },
  { category: "", description: "Elevation View 2:", sortOrder: 8 },
  { category: "", description: "Superstructure Underside View (Type 1):", sortOrder: 9 },
  { category: "", description: "Superstructure Underside View (Type 2):", sortOrder: 10 },
  { category: "", description: "Superstructure Underside View (Type 3):", sortOrder: 11 },
  { category: "", description: "Fracture Critical Bent Cap Elevation: Bent #", looking: "North", sortOrder: 12 },
  { category: "", description: "Fracture Critical Bent Cap Elevation: Bent #", looking: "North", sortOrder: 13 },
  { category: "", description: "Fracture Critical Bent Cap Elevation: Bent #", sortOrder: 14 },
  { category: "", description: "", sortOrder: 15 },
  { category: "", description: "", sortOrder: 16 },
  { category: "", description: "", sortOrder: 17 },
  { category: "", description: "", sortOrder: 18 },
  { category: "", description: "", sortOrder: 19 },
  { category: "", description: "", sortOrder: 20 },
];

export const SC_SCDOT_TEMPLATE: NcTemplateEntry[] = [
  { category: "Posting Signs",       description: "",                                      entryType: "inventory", sortOrder: 10 },
  { category: "Approaches",          description: "XXXXX Approach",                        entryType: "inventory", sortOrder: 1  },
  { category: "Approaches",          description: "XXXXX Approach",                        entryType: "inventory", sortOrder: 2  },
  { category: "Approaches",          description: "Backstation (XXXXX Approach Looking)",  entryType: "inventory", sortOrder: 3  },
  { category: "Approaches",          description: "Upstation (XXXXX Approach Looking)",    entryType: "inventory", sortOrder: 4  },
  { category: "Profiles",            description: "West Profile Looking East",             entryType: "inventory", sortOrder: 5  },
  { category: "Profiles",            description: "East Profile Looking West",             entryType: "inventory", sortOrder: 6  },
  { category: "Feature Intersected", description: "Feature Intersected (Looking XXXX)",   entryType: "inventory", sortOrder: 7  },
  { category: "Feature Intersected", description: "Feature Intersected (Looking XXXX)",   entryType: "inventory", sortOrder: 8  },
  { category: "Asset ID Plaque",     description: "Asset ID Plaque at Bent 1 (XX Corner)",entryType: "inventory", sortOrder: 9  },
  { category: "Roadside Hardware",   description: "Typical Bridge Railing",               entryType: "inventory", sortOrder: 11 },
  { category: "Roadside Hardware",   description: "Typical Railing Transition",           entryType: "inventory", sortOrder: 12 },
  { category: "Top of Deck",         description: "Concrete Bridge Deck",                 entryType: "inventory", sortOrder: 13 },
  { category: "Joints",              description: "Typical",                              entryType: "inventory", sortOrder: 15 },
  { category: "Superstructure",      description: "Typical Superstructure (Span 1 Shown)",entryType: "inventory", sortOrder: 20 },
  { category: "Bearings",            description: "",                                     entryType: "inventory", sortOrder: 25 },
  { category: "Substructure",        description: "Typical End Bent",                     entryType: "inventory", sortOrder: 30 },
  { category: "Substructure",        description: "Typical Interior Bent",                entryType: "inventory", sortOrder: 32 },
  { category: "Deck",                description: "",                                     entryType: "defect",    sortOrder: 10 },
  { category: "Beams",               description: "",                                     entryType: "defect",    sortOrder: 15 },
  { category: "Piles/Columns",       description: "",                                     entryType: "defect",    sortOrder: 20 },
  { category: "Pier Caps",           description: "",                                     entryType: "defect",    sortOrder: 23 },
  { category: "Bearings",            description: "",                                     entryType: "defect",    sortOrder: 30 },
  { category: "Joints",              description: "",                                     entryType: "defect",    sortOrder: 31 },
  { category: "Railings",            description: "",                                     entryType: "defect",    sortOrder: 33 },
];

// ── Stations-ahead direction substitution ─────────────────────────────────────
type CardinalDir = "North" | "East" | "South" | "West";
const VALID_DIRS = new Set<string>(["North", "East", "South", "West"]);
const OPPOSITE: Record<CardinalDir, CardinalDir> = { North:"South", South:"North", East:"West", West:"East" };
const CW90: Record<CardinalDir, CardinalDir>     = { North:"East",  East:"South",  South:"West",  West:"North" };
const CCW90: Record<CardinalDir, CardinalDir>    = { North:"West",  West:"South",  South:"East",  East:"North" };

/**
 * Resolve XXXXX / XXXX placeholders in template entry descriptions and looking
 * fields based on the chosen stations-ahead direction.
 *
 * Rules (apply to any template with these placeholder patterns):
 *   - 1st "XXXXX Approach"                      → same as SA
 *   - 2nd "XXXXX Approach"                      → opposite of SA
 *   - "Upstation (XXXXX Approach Looking)"       → same as SA
 *   - 1st "Feature Intersected (Looking XXXX)"  → 90° CW from SA
 *   - 2nd "Feature Intersected (Looking XXXX)"  → 270° CW from SA
 */
export function applyStationsAhead(
  entries: NcTemplateEntry[],
  stationsAhead: string,
): NcTemplateEntry[] {
  if (!VALID_DIRS.has(stationsAhead)) return entries;
  const sa = stationsAhead as CardinalDir;

  let approachCount = 0;
  let featureCount  = 0;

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

    return e;
  });
}

export const DIRECTION_OPTIONS = [
  "West to East",
  "South to North",
  "East to West",
  "North to South",
];

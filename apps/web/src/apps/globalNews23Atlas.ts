/**
 * Temporary invented GlobalNews23 atlas geometry (not Earth).
 * Clustered loosely by seed blocs for desk readability until the beta map.
 * Polygons are non-overlapping tiles — desk chart, not geography.
 */

import type { WorldNationId } from "@h4ck/shared";

export type AtlasLayer = "politics" | "products" | "preferences";

export const ATLAS_VIEWBOX = { w: 1000, h: 640 } as const;

export const BLOC_COLORS: Record<string, string> = {
  "Berendir Pact": "#3d5a80",
  "Berendir Pact (orbit)": "#5b7fa6",
  "Goro-Tuscaria Axis": "#b33a2b",
  "Paraten Circle": "#2f6b4f",
  "Swing (Pact / Circle)": "#8a6a20",
  "Non-aligned": "#6a6356",
};

/** Compact desk glyphs — invented callsigns, not ISO. */
export const NATION_GLYPHS: Record<WorldNationId, string> = {
  golia: "GO",
  braka: "BK",
  domo: "DO",
  goro: "GR",
  tuscaria: "TU",
  homiria_nord: "HN",
  homiria_sud: "HS",
  amaran: "AM",
  lowe: "LW",
  soveriti: "SV",
  malla: "MA",
  parateni: "PA",
  berendir: "BE",
  samassa: "SA",
  unidas: "UN",
  domoria: "DM",
  boloenta: "BO",
  weren: "WE",
  jota: "JO",
  zaniry: "ZA",
  amyriad: "AY",
  lasty: "LA",
  porran: "PO",
};

export interface AtlasNationShape {
  id: WorldNationId;
  /** SVG polygon points string */
  points: string;
  /** Label anchor */
  cx: number;
  cy: number;
}

/**
 * Invented landmass tiles (west Axis · Homiria seam · Domoria · east Pact · SE Circle).
 * Hand-placed non-overlapping polygons for a newspaper-desk silhouette.
 */
export const ATLAS_SHAPES: AtlasNationShape[] = [
  // —— West: Goro–Tuscaria Axis ——
  {
    id: "goro",
    points: "36,44 198,36 218,128 188,168 42,152",
    cx: 130,
    cy: 100,
  },
  {
    id: "tuscaria",
    points: "36,168 188,178 208,292 58,312 32,230",
    cx: 112,
    cy: 236,
  },
  {
    id: "braka",
    points: "228,36 348,28 368,118 238,142",
    cx: 296,
    cy: 80,
  },
  {
    id: "golia",
    points: "218,158 348,142 368,258 228,278",
    cx: 290,
    cy: 208,
  },
  {
    id: "weren",
    points: "48,328 208,308 228,408 68,428",
    cx: 136,
    cy: 368,
  },
  {
    id: "porran",
    points: "238,298 368,278 382,388 248,412",
    cx: 310,
    cy: 344,
  },

  // —— Homiria seam (N Axis / S Pact-orbit) ——
  {
    id: "homiria_nord",
    points: "388,28 508,22 528,112 398,132",
    cx: 456,
    cy: 72,
  },
  {
    id: "homiria_sud",
    points: "388,148 528,132 542,208 402,228",
    cx: 464,
    cy: 178,
  },

  // —— Center isolates / swing ——
  {
    id: "zaniry",
    points: "8,10 86,4 96,38 14,46",
    cx: 50,
    cy: 24,
  },
  {
    id: "soveriti",
    points: "548,18 648,12 662,78 558,92",
    cx: 604,
    cy: 48,
  },
  {
    id: "domoria",
    points: "552,118 698,102 718,268 568,288",
    cx: 634,
    cy: 192,
  },
  {
    id: "boloenta",
    points: "558,304 708,288 722,388 572,408",
    cx: 640,
    cy: 346,
  },

  // —— East: Berendir Pact ——
  {
    id: "lowe",
    points: "678,12 758,8 772,68 688,80",
    cx: 724,
    cy: 40,
  },
  {
    id: "amyriad",
    points: "788,10 898,6 912,72 798,84",
    cx: 848,
    cy: 42,
  },
  {
    id: "unidas",
    points: "738,98 838,88 852,218 748,232",
    cx: 794,
    cy: 158,
  },
  {
    id: "berendir",
    points: "862,88 978,78 988,228 868,242",
    cx: 924,
    cy: 156,
  },
  {
    id: "samassa",
    points: "748,248 988,238 992,328 758,342",
    cx: 870,
    cy: 288,
  },

  // —— SE: Paraten Circle ——
  {
    id: "amaran",
    points: "558,428 668,414 682,488 572,504",
    cx: 620,
    cy: 456,
  },
  {
    id: "domo",
    points: "692,398 778,388 792,458 702,472",
    cx: 740,
    cy: 428,
  },
  {
    id: "parateni",
    points: "698,488 838,468 852,568 708,588",
    cx: 774,
    cy: 528,
  },
  {
    id: "malla",
    points: "862,398 978,388 988,508 868,522",
    cx: 924,
    cy: 452,
  },
  {
    id: "lasty",
    points: "558,520 688,508 698,588 568,602",
    cx: 628,
    cy: 554,
  },

  // —— Far island ——
  {
    id: "jota",
    points: "878,548 978,538 988,608 888,618",
    cx: 932,
    cy: 576,
  },
];

export const ATLAS_SHAPE_BY_ID: Record<WorldNationId, AtlasNationShape> =
  Object.fromEntries(ATLAS_SHAPES.map((s) => [s.id, s])) as Record<
    WorldNationId,
    AtlasNationShape
  >;

/** Short EN chip for alliance / bloc column. */
export function blocChip(bloc: string): string {
  switch (bloc) {
    case "Berendir Pact":
      return "Pact";
    case "Berendir Pact (orbit)":
      return "Pact·orbit";
    case "Goro-Tuscaria Axis":
      return "Axis";
    case "Paraten Circle":
      return "Circle";
    case "Swing (Pact / Circle)":
      return "Swing";
    case "Non-aligned":
      return "Non-aligned";
    default:
      return bloc;
  }
}

/** Product-layer tint from industry side + affinity. */
export function productFill(
  side: "left" | "right",
  affinity: number,
): string {
  const a = Math.min(1, Math.max(0.35, affinity));
  if (side === "right") {
    return `rgb(${Math.round(150 + 35 * a)} ${Math.round(72 - 18 * a)} ${Math.round(42 - 8 * a)})`;
  }
  return `rgb(${Math.round(42 + 18 * a)} ${Math.round(110 + 35 * a)} ${Math.round(95 + 18 * a)})`;
}

/** Preferences-layer intensity from top affinity (desk seed prefs). */
export function preferenceFill(affinity: number): string {
  const a = Math.min(1, Math.max(0.25, affinity));
  const light = Math.round(120 + 70 * (1 - a));
  return `rgb(${Math.round(45 + 20 * a)} ${Math.round(70 + 25 * a)} ${light})`;
}

/**
 * GlobalNews23 fantasy-world atlas.
 * Geographic basemap (raster underlay + SVG terrain) with irregular nation
 * polygons that follow landforms — not rect wire tiles. Politics / products /
 * preferences are translucent overlays on the same geography.
 */

import type { WorldNationId } from "@h4ck/shared";

export type AtlasLayer = "politics" | "products" | "preferences";

/** Matches `public/maps/fantasy-world-basemap.jpg` (1280×720). */
export const ATLAS_VIEWBOX = { w: 1280, h: 720 } as const;

export const ATLAS_BASEMAP_SRC = "/maps/fantasy-world-basemap.jpg";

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
  /** SVG path `d` — jagged borders along coasts / ridges / rivers */
  d: string;
  /** Label anchor */
  cx: number;
  cy: number;
}

/** Soft continent underlays (silhouette fallback / terrain guides). */
export const ATLAS_LANDMASSES: string[] = [
  // Western continent — jagged outline approximating the basemap
  "M 105 175 L 95 140 L 110 95 L 155 70 L 210 55 L 270 60 L 330 75 L 385 95 L 430 115 L 475 145 L 505 185 L 520 235 L 515 290 L 500 345 L 485 400 L 460 455 L 425 505 L 375 545 L 315 570 L 250 575 L 195 555 L 150 510 L 125 450 L 110 385 L 100 320 L 95 255 L 105 175 Z",
  // Eastern continent
  "M 690 155 L 720 110 L 775 85 L 840 75 L 910 85 L 975 110 L 1035 145 L 1085 190 L 1120 245 L 1135 310 L 1125 375 L 1095 430 L 1050 475 L 990 505 L 920 520 L 855 510 L 800 480 L 755 430 L 725 370 L 705 305 L 690 240 L 690 155 Z",
  // SE archipelago
  "M 1060 545 L 1095 535 L 1125 555 L 1115 590 L 1075 595 L 1050 570 Z",
  "M 1145 575 L 1185 565 L 1210 595 L 1190 625 L 1150 620 L 1135 595 Z",
  "M 1025 600 L 1055 595 L 1065 625 L 1035 640 L 1015 620 Z",
];

/** Mountain ridge strokes (desk ink over basemap). */
export const ATLAS_MOUNTAINS: string[] = [
  "M 175 130 L 210 175 L 240 230 L 265 295 L 295 360 L 330 420",
  "M 230 150 L 260 205 L 285 270 L 310 335",
  // Homiria freeze ridge
  "M 455 160 L 470 210 L 475 265 L 465 320",
  // Domoria / east massif
  "M 760 195 L 790 245 L 810 305 L 825 365 L 845 420",
  "M 980 160 L 1005 215 L 1025 275 L 1040 340 L 1055 400",
  "M 900 430 L 935 465 L 970 495 L 1005 520",
];

/** River strokes draining to coasts. */
export const ATLAS_RIVERS: string[] = [
  "M 250 280 L 210 315 L 165 345 L 130 365",
  "M 300 320 L 340 355 L 380 385 L 415 405",
  "M 470 270 L 505 295 L 525 330 L 535 360",
  "M 810 340 L 770 365 L 735 400 L 715 430",
  "M 810 340 L 855 360 L 900 370 L 945 360",
  "M 1025 310 L 1060 345 L 1095 380 L 1125 400",
  "M 955 495 L 990 520 L 1025 545 L 1055 565",
];

/**
 * 23 irregular nation paths — shared jagged borders along coasts, ridges,
 * and rivers. West Axis + Homiria seam · east Domoria/Pact · SE Circle · isles.
 */
export const ATLAS_SHAPES: AtlasNationShape[] = [
  // —— Far NW rocky isle ——
  {
    id: "zaniry",
    d: "M 52 50 L 68 34 L 90 32 L 108 48 L 112 68 L 98 88 L 74 94 L 54 78 L 48 62 Z",
    cx: 78,
    cy: 62,
  },

  // —— Western continent: Axis (jagged coasts / ridge edges) ——
  {
    id: "goro",
    d: "M 118 130 L 132 100 L 155 78 L 185 65 L 220 58 L 255 62 L 285 78 L 310 105 L 325 135 L 330 165 L 318 195 L 295 218 L 265 230 L 230 232 L 195 220 L 165 200 L 140 170 L 125 148 Z",
    cx: 225,
    cy: 144,
  },
  {
    id: "braka",
    d: "M 310 95 L 340 75 L 375 70 L 415 82 L 448 105 L 462 135 L 460 168 L 445 195 L 415 210 L 380 215 L 350 200 L 328 175 L 318 145 L 312 115 Z",
    cx: 383,
    cy: 142,
  },
  {
    id: "tuscaria",
    d: "M 112 235 L 145 208 L 180 205 L 215 218 L 248 240 L 272 270 L 282 305 L 275 340 L 255 370 L 220 390 L 180 395 L 145 380 L 120 350 L 108 310 L 105 270 Z",
    cx: 191,
    cy: 299,
  },
  {
    id: "golia",
    d: "M 272 235 L 305 215 L 345 212 L 385 228 L 415 255 L 432 290 L 428 330 L 405 360 L 368 375 L 330 370 L 300 348 L 280 310 L 272 270 Z",
    cx: 349,
    cy: 292,
  },
  {
    id: "weren",
    d: "M 125 400 L 160 382 L 200 388 L 230 410 L 242 445 L 232 480 L 205 505 L 165 508 L 130 485 L 115 450 L 118 420 Z",
    cx: 175,
    cy: 443,
  },
  {
    id: "porran",
    d: "M 242 388 L 280 372 L 320 380 L 348 405 L 358 440 L 345 475 L 315 495 L 275 488 L 248 460 L 240 420 Z",
    cx: 297,
    cy: 432,
  },

  // —— Homiria seam (freeze ridge on E shore of west continent) ——
  {
    id: "homiria_nord",
    d: "M 448 108 L 475 92 L 505 95 L 528 115 L 542 145 L 538 175 L 518 195 L 488 200 L 462 185 L 448 160 L 444 130 Z",
    cx: 491,
    cy: 145,
  },
  {
    id: "homiria_sud",
    d: "M 438 205 L 475 190 L 512 198 L 535 225 L 542 260 L 532 295 L 505 318 L 468 322 L 438 300 L 425 265 L 428 230 Z",
    cx: 482,
    cy: 255,
  },

  // —— Eastern continent: Domoria hinge + swing ——
  {
    id: "soveriti",
    d: "M 700 118 L 735 95 L 775 92 L 812 108 L 828 138 L 822 168 L 790 185 L 748 188 L 712 170 L 698 142 Z",
    cx: 762,
    cy: 140,
  },
  {
    id: "domoria",
    d: "M 695 195 L 735 168 L 785 160 L 835 170 L 880 195 L 905 235 L 915 280 L 905 325 L 875 365 L 830 385 L 780 382 L 735 355 L 708 310 L 692 255 Z",
    cx: 805,
    cy: 270,
  },
  {
    id: "boloenta",
    d: "M 755 392 L 805 375 L 855 385 L 882 420 L 870 458 L 825 475 L 775 465 L 748 430 Z",
    cx: 814,
    cy: 425,
  },

  // —— East: Berendir Pact ——
  {
    id: "lowe",
    d: "M 820 88 L 855 72 L 890 78 L 912 100 L 908 128 L 880 145 L 845 148 L 818 128 L 815 105 Z",
    cx: 860,
    cy: 110,
  },
  {
    id: "amyriad",
    d: "M 920 92 L 960 75 L 1005 82 L 1038 108 L 1048 142 L 1025 172 L 985 185 L 945 170 L 922 140 Z",
    cx: 983,
    cy: 130,
  },
  {
    id: "unidas",
    d: "M 850 175 L 890 158 L 930 168 L 952 200 L 948 245 L 925 280 L 885 295 L 845 285 L 820 250 L 822 210 Z",
    cx: 887,
    cy: 227,
  },
  {
    id: "berendir",
    d: "M 952 180 L 995 165 L 1045 175 L 1078 210 L 1090 255 L 1075 300 L 1035 335 L 990 345 L 955 320 L 938 275 L 940 220 Z",
    cx: 1008,
    cy: 253,
  },
  {
    id: "samassa",
    d: "M 895 300 L 945 282 L 1005 292 L 1048 328 L 1055 375 L 1025 415 L 970 430 L 920 410 L 890 365 L 888 325 Z",
    cx: 964,
    cy: 352,
  },

  // —— SE: Paraten Circle ——
  {
    id: "amaran",
    d: "M 815 435 L 855 418 L 895 428 L 912 462 L 898 498 L 855 512 L 815 492 L 805 460 Z",
    cx: 856,
    cy: 463,
  },
  {
    id: "domo",
    d: "M 912 428 L 952 412 L 992 428 L 1008 462 L 990 495 L 950 505 L 915 480 L 908 450 Z",
    cx: 953,
    cy: 458,
  },
  {
    id: "lasty",
    d: "M 785 500 L 825 482 L 865 495 L 878 535 L 850 562 L 805 558 L 775 530 Z",
    cx: 826,
    cy: 523,
  },
  {
    id: "parateni",
    d: "M 870 515 L 920 498 L 970 512 L 995 555 L 980 600 L 930 618 L 875 600 L 855 555 Z",
    cx: 924,
    cy: 557,
  },
  {
    id: "malla",
    d: "M 998 468 L 1045 450 L 1090 470 L 1110 515 L 1085 555 L 1035 565 L 995 535 L 990 495 Z",
    cx: 1044,
    cy: 507,
  },

  // —— Far SE island chain (Jota) ——
  {
    id: "jota",
    d: "M 1140 568 L 1175 550 L 1210 565 L 1225 598 L 1205 628 L 1160 630 L 1132 600 Z",
    cx: 1178,
    cy: 591,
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

/** Politics fill opacity so the geographic basemap reads through. */
export const LAYER_FILL_OPACITY: Record<AtlasLayer, number> = {
  politics: 0.58,
  products: 0.52,
  preferences: 0.5,
};

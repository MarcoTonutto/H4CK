/**
 * Seed geopolitics - 23 states from docs/stati-mondo.md.
 * Nation ids/slugs stay stable; display names and blocs are English UI labels.
 * Nation sector affinity is derived from economy lean + preferred industries.
 */

import {
  INDUSTRY_SECTORS,
  type IndustrySectorId,
  isIndustrySectorId,
} from "./sectors.js";

export const WORLD_NATION_IDS = [
  "golia",
  "braka",
  "domo",
  "goro",
  "tuscaria",
  "homiria_nord",
  "homiria_sud",
  "amaran",
  "lowe",
  "soveriti",
  "malla",
  "parateni",
  "berendir",
  "samassa",
  "unidas",
  "domoria",
  "boloenta",
  "weren",
  "jota",
  "zaniry",
  "amyriad",
  "lasty",
  "porran",
] as const;

export type WorldNationId = (typeof WORLD_NATION_IDS)[number];

export type NationSize = "small" | "medium" | "large";
export type HackDifficulty = "easy" | "medium" | "hard";

/**
 * Economy lean on −1…+1 (left → right).
 * Derived from stati-mondo inclinazione economia - no invented poles.
 */
export type EconomyLean = -1 | -0.5 | 0 | 0.5 | 1;

export interface WorldNation {
  id: WorldNationId;
  /** English display name (ids/slugs stay stable) */
  name: string;
  size: NationSize;
  hackDifficulty: HackDifficulty;
  /** −1 left … +1 right */
  economyLean: EconomyLean;
  /** Short EN labels for GlobalNews23 */
  axes: {
    economy: string;
    power: string;
    foreign: string;
  };
  bloc: string;
  /** Preferred industry sectors from seed industries */
  preferredSectors: IndustrySectorId[];
  /** Ally / friend nation ids (undirected seed graph, listed both ways where needed) */
  friends: WorldNationId[];
  rivals: WorldNationId[];
}

export const WORLD_NATIONS: Record<WorldNationId, WorldNation> = {
  golia: {
    id: "golia",
    name: "Golia",
    size: "large",
    hackDifficulty: "hard",
    economyLean: 1,
    axes: {
      economy: "right",
      power: "authoritarian",
      foreign: "isolationist",
    },
    bloc: "Goro-Tuscaria Axis",
    preferredSectors: ["fossil_energy", "defense", "mining", "automotive"],
    friends: ["goro", "tuscaria", "braka", "weren", "homiria_nord"],
    rivals: ["domoria", "berendir"],
  },
  braka: {
    id: "braka",
    name: "Braka",
    size: "medium",
    hackDifficulty: "medium",
    economyLean: 1,
    axes: {
      economy: "right",
      power: "authoritarian",
      foreign: "isolationist",
    },
    bloc: "Goro-Tuscaria Axis",
    preferredSectors: ["defense", "mining", "automotive"],
    friends: ["golia", "homiria_nord", "porran", "tuscaria"],
    rivals: ["homiria_sud"],
  },
  domo: {
    id: "domo",
    name: "Domo",
    size: "small",
    hackDifficulty: "easy",
    economyLean: -1,
    axes: {
      economy: "left",
      power: "liberal",
      foreign: "isolationist",
    },
    bloc: "Paraten Circle",
    preferredSectors: ["software", "telecom", "recycling", "media"],
    friends: ["parateni", "malla", "amaran", "lasty"],
    rivals: [],
  },
  goro: {
    id: "goro",
    name: "Union of the States of Goro",
    size: "large",
    hackDifficulty: "hard",
    economyLean: 1,
    axes: {
      economy: "right",
      power: "authoritarian",
      foreign: "internationalist",
    },
    bloc: "Goro-Tuscaria Axis",
    preferredSectors: ["fossil_energy", "defense", "mining", "automotive"],
    friends: ["tuscaria", "golia", "homiria_nord", "weren", "braka"],
    rivals: ["berendir"],
  },
  tuscaria: {
    id: "tuscaria",
    name: "Alliance of Tuscaria",
    size: "large",
    hackDifficulty: "hard",
    economyLean: 1,
    axes: {
      economy: "right",
      power: "semi-authoritarian",
      foreign: "internationalist",
    },
    bloc: "Goro-Tuscaria Axis",
    preferredSectors: ["mining", "defense", "automotive", "fossil_energy"],
    friends: ["goro", "golia", "braka", "porran"],
    rivals: ["samassa", "unidas"],
  },
  homiria_nord: {
    id: "homiria_nord",
    name: "Northern Homiria",
    size: "large",
    hackDifficulty: "hard",
    economyLean: 1,
    axes: {
      economy: "right",
      power: "authoritarian",
      foreign: "isolationist",
    },
    bloc: "Goro-Tuscaria Axis",
    preferredSectors: ["mining", "fossil_energy", "defense", "automotive"],
    friends: ["goro", "golia", "braka", "zaniry"],
    rivals: ["homiria_sud", "berendir"],
  },
  homiria_sud: {
    id: "homiria_sud",
    name: "Southern Homiria",
    size: "medium",
    hackDifficulty: "medium",
    economyLean: -0.5,
    axes: {
      economy: "center-left",
      power: "liberal",
      foreign: "internationalist",
    },
    bloc: "Berendir Pact (orbit)",
    preferredSectors: [
      "logistics",
      "media",
      "consumer_electronics",
      "food_processing",
    ],
    friends: ["berendir", "lowe", "amaran", "amyriad"],
    rivals: ["homiria_nord", "braka"],
  },
  amaran: {
    id: "amaran",
    name: "Amaran",
    size: "small",
    hackDifficulty: "easy",
    economyLean: -1,
    axes: {
      economy: "left",
      power: "liberal",
      foreign: "internationalist",
    },
    bloc: "Paraten Circle",
    preferredSectors: [
      "pharma_generics",
      "renewable_energy",
      "media",
      "software",
    ],
    friends: ["parateni", "domo", "homiria_sud", "amyriad", "lowe"],
    rivals: ["golia", "homiria_nord"],
  },
  lowe: {
    id: "lowe",
    name: "Lowe",
    size: "small",
    hackDifficulty: "easy",
    economyLean: -0.5,
    axes: {
      economy: "center-left",
      power: "liberal",
      foreign: "internationalist",
    },
    bloc: "Berendir Pact (orbit)",
    preferredSectors: [
      "renewable_energy",
      "pharma_generics",
      "software",
      "banking",
    ],
    friends: ["amyriad", "unidas", "homiria_sud", "berendir", "amaran"],
    rivals: ["weren", "goro"],
  },
  soveriti: {
    id: "soveriti",
    name: "Soveriti",
    size: "medium",
    hackDifficulty: "medium",
    economyLean: 0.5,
    axes: {
      economy: "center-right",
      power: "soft-authoritarian",
      foreign: "isolationist",
    },
    bloc: "Non-aligned",
    preferredSectors: ["agribusiness", "food_processing", "media", "tobacco"],
    friends: ["malla"],
    rivals: [],
  },
  malla: {
    id: "malla",
    name: "Kingdom of Malla",
    size: "medium",
    hackDifficulty: "medium",
    economyLean: 0,
    axes: {
      economy: "center",
      power: "semi-liberal",
      foreign: "internationalist",
    },
    bloc: "Paraten Circle",
    preferredSectors: [
      "real_estate",
      "media",
      "insurance",
      "private_healthcare",
    ],
    friends: ["parateni", "domo", "soveriti", "jota", "unidas"],
    rivals: [],
  },
  parateni: {
    id: "parateni",
    name: "Union of the Parateni Kingdoms",
    size: "large",
    hackDifficulty: "hard",
    economyLean: -0.5,
    axes: {
      economy: "center-left",
      power: "liberal",
      foreign: "internationalist",
    },
    bloc: "Paraten Circle",
    preferredSectors: [
      "agribusiness",
      "renewable_energy",
      "food_processing",
      "logistics",
    ],
    friends: ["malla", "domo", "amaran", "lasty"],
    rivals: ["domoria"],
  },
  berendir: {
    id: "berendir",
    name: "United States of Berendir",
    size: "large",
    hackDifficulty: "hard",
    economyLean: 0.5,
    axes: {
      economy: "center-right",
      power: "liberal",
      foreign: "internationalist",
    },
    bloc: "Berendir Pact",
    preferredSectors: ["software", "banking", "media", "telecom"],
    friends: ["unidas", "samassa", "lowe", "amyriad", "homiria_sud"],
    rivals: ["goro", "tuscaria"],
  },
  samassa: {
    id: "samassa",
    name: "Samassa",
    size: "medium",
    hackDifficulty: "medium",
    economyLean: 0,
    axes: {
      economy: "center",
      power: "liberal",
      foreign: "internationalist",
    },
    bloc: "Berendir Pact",
    preferredSectors: ["logistics", "insurance", "banking", "telecom"],
    friends: ["berendir", "unidas", "boloenta"],
    rivals: ["weren"],
  },
  unidas: {
    id: "unidas",
    name: "Unidas",
    size: "medium",
    hackDifficulty: "medium",
    economyLean: 0,
    axes: {
      economy: "center",
      power: "liberal",
      foreign: "internationalist",
    },
    bloc: "Berendir Pact",
    preferredSectors: [
      "real_estate",
      "media",
      "banking",
      "private_healthcare",
    ],
    friends: ["berendir", "samassa", "lowe", "homiria_sud"],
    rivals: ["boloenta", "golia"],
  },
  domoria: {
    id: "domoria",
    name: "Domoria",
    size: "large",
    hackDifficulty: "hard",
    economyLean: 0,
    axes: {
      economy: "center",
      power: "mixed",
      foreign: "non-aligned",
    },
    bloc: "Non-aligned",
    preferredSectors: [
      "mining",
      "fossil_energy",
      "renewable_energy",
      "automotive",
    ],
    friends: ["boloenta"],
    rivals: ["golia", "parateni"],
  },
  boloenta: {
    id: "boloenta",
    name: "Boloenta",
    size: "medium",
    hackDifficulty: "medium",
    economyLean: 0,
    axes: {
      economy: "center",
      power: "liberal",
      foreign: "internationalist",
    },
    bloc: "Swing (Pact / Circle)",
    preferredSectors: ["banking", "logistics", "insurance", "telecom"],
    friends: ["samassa", "domoria"],
    rivals: ["unidas"],
  },
  weren: {
    id: "weren",
    name: "Weren",
    size: "medium",
    hackDifficulty: "medium",
    economyLean: 0.5,
    axes: {
      economy: "center-right",
      power: "soft-authoritarian",
      foreign: "internationalist",
    },
    bloc: "Goro-Tuscaria Axis",
    preferredSectors: ["fossil_energy", "mining", "insurance", "automotive"],
    friends: ["goro", "golia", "boloenta", "homiria_nord"],
    rivals: ["samassa", "lowe"],
  },
  jota: {
    id: "jota",
    name: "Jota",
    size: "small",
    hackDifficulty: "easy",
    economyLean: 0,
    axes: {
      economy: "center",
      power: "liberal",
      foreign: "isolationist",
    },
    bloc: "Non-aligned",
    preferredSectors: [
      "food_processing",
      "logistics",
      "media",
      "recycling",
    ],
    friends: ["malla"],
    rivals: [],
  },
  zaniry: {
    id: "zaniry",
    name: "Zaniry",
    size: "small",
    hackDifficulty: "easy",
    economyLean: -1,
    axes: {
      economy: "left",
      power: "authoritarian",
      foreign: "isolationist",
    },
    bloc: "Non-aligned",
    preferredSectors: ["mining", "media", "recycling", "food_processing"],
    friends: ["homiria_nord"],
    rivals: ["berendir", "unidas"],
  },
  amyriad: {
    id: "amyriad",
    name: "Amyriad",
    size: "small",
    hackDifficulty: "easy",
    economyLean: -1,
    axes: {
      economy: "left",
      power: "liberal",
      foreign: "internationalist",
    },
    bloc: "Berendir Pact (orbit)",
    preferredSectors: [
      "media",
      "software",
      "adult_entertainment",
      "telecom",
    ],
    friends: ["lowe", "amaran", "berendir", "homiria_sud"],
    rivals: ["homiria_nord", "golia"],
  },
  lasty: {
    id: "lasty",
    name: "Lasty",
    size: "small",
    hackDifficulty: "easy",
    economyLean: -0.5,
    axes: {
      economy: "center-left",
      power: "liberal",
      foreign: "isolationist",
    },
    bloc: "Paraten Circle",
    preferredSectors: [
      "food_processing",
      "agribusiness",
      "recycling",
      "media",
    ],
    friends: ["parateni", "domo"],
    rivals: [],
  },
  porran: {
    id: "porran",
    name: "Porran",
    size: "small",
    hackDifficulty: "easy",
    economyLean: 1,
    axes: {
      economy: "right",
      power: "authoritarian",
      foreign: "isolationist",
    },
    bloc: "Goro-Tuscaria Axis",
    preferredSectors: ["mining", "defense", "tobacco", "automotive"],
    friends: ["tuscaria", "braka"],
    rivals: ["homiria_sud", "amaran"],
  },
};

export const WORLD_NATION_LIST: WorldNation[] = WORLD_NATION_IDS.map(
  (id) => WORLD_NATIONS[id],
);

export function isWorldNationId(value: string): value is WorldNationId {
  return (WORLD_NATION_IDS as readonly string[]).includes(value);
}

/** H4CK world_targets id for a nation (`state-<nationId>`). */
export function stateWorldTargetId(nationId: WorldNationId): string {
  return `state-${nationId}`;
}

/**
 * Tight alliance cliques from mondo.md (“Alleanza stretta”).
 * Each clique member counts the other members as allies (×5 in temp power).
 */
export const WORLD_ALLY_CLIQUES: readonly (readonly WorldNationId[])[] = [
  ["berendir", "unidas", "samassa"],
  ["goro", "tuscaria", "golia"],
  ["parateni", "malla", "domo"],
] as const;

/** NPC company world_targets id seated in each nation (1:1 seed). */
export const NPC_COMPANY_BY_NATION: Record<WorldNationId, string> = {
  golia: "company-karnavex-arms",
  braka: "company-veldrik-security",
  domo: "company-civicnet-domo",
  goro: "company-goroenergo",
  tuscaria: "company-tuscar-foundries",
  homiria_nord: "company-nordforge-steel",
  homiria_sud: "company-sunveil-hospitality",
  amaran: "company-heliora-ethica",
  lowe: "company-verdant-ledger",
  soveriti: "company-sanctara-harvest",
  malla: "company-maison-mallare",
  parateni: "company-paraten-greenways",
  berendir: "company-aetherion-systems",
  samassa: "company-tidegate-maritime",
  unidas: "company-unidas-retail",
  domoria: "company-deepvein-commodities",
  boloenta: "company-clearspan-bank",
  weren: "company-pipehold-energy",
  jota: "company-coralreach",
  zaniry: "company-peoples-ore",
  amyriad: "company-signalweave",
  lasty: "company-hillcroft-foods",
  porran: "company-frontier-korr",
};

/**
 * Display names for the 23 seeded NPC companies (1:1 with nations).
 * Kept in shared so the in-game Wiki and client copy stay aligned with seed ids.
 */
export const NPC_COMPANY_LABELS: Readonly<Record<string, string>> = {
  "company-karnavex-arms": "Karnavex Arms Group",
  "company-veldrik-security": "Veldrik Security Works",
  "company-civicnet-domo": "CivicNet Domo",
  "company-goroenergo": "GoroEnergo Export",
  "company-tuscar-foundries": "Tuscar Heavy Foundries",
  "company-nordforge-steel": "Nordforge Steel Concern",
  "company-sunveil-hospitality": "Sunveil Hospitality Group",
  "company-heliora-ethica": "Heliora Ethica Labs",
  "company-verdant-ledger": "Verdant Ledger Partners",
  "company-sanctara-harvest": "Sanctara Harvest Co-op",
  "company-maison-mallare": "Maison Mallaré",
  "company-paraten-greenways": "Paraten Greenways",
  "company-aetherion-systems": "Aetherion Systems",
  "company-tidegate-maritime": "Tidegate Maritime",
  "company-unidas-retail": "Unidas Retail Standards",
  "company-deepvein-commodities": "Deepvein Commodities",
  "company-clearspan-bank": "Clearspan Trade Bank",
  "company-pipehold-energy": "Pipehold Energy",
  "company-coralreach": "Coralreach Fisheries",
  "company-peoples-ore": "People's Ore Collective",
  "company-signalweave": "Signalweave Studio",
  "company-hillcroft-foods": "Hillcroft Niche Foods",
  "company-frontier-korr": "Frontier Korr Security",
  // Extra soft-band seeds (not 1:1 with a nation seat; still world companies).
  "company-softpay": "SoftPay Inc.",
  "company-quickloan": "QuickLoan Co.",
};

/** One row per nation ↔ NPC company seating (23). */
export const WORLD_NPC_COMPANY_LIST: readonly {
  nationId: WorldNationId;
  nationName: string;
  companyId: string;
  companyLabel: string;
}[] = WORLD_NATION_IDS.map((nationId) => {
  const companyId = NPC_COMPANY_BY_NATION[nationId];
  return {
    nationId,
    nationName: WORLD_NATIONS[nationId].name,
    companyId,
    companyLabel: NPC_COMPANY_LABELS[companyId] ?? companyId,
  };
});

function allyIdsFor(nationId: WorldNationId): WorldNationId[] {
  for (const clique of WORLD_ALLY_CLIQUES) {
    if (clique.includes(nationId)) {
      return clique.filter((id) => id !== nationId);
    }
  }
  return [];
}

/**
 * Temp power parts from shared geopolitics seed.
 * Allies = tight-clique partners; friends = other `friends[]` edges;
 * companies = NPC company in territory (alpha: always 1).
 */
export function statePowerPartsFromSeed(nationId: WorldNationId): {
  allies: number;
  friendlyStates: number;
  companiesInTerritory: number;
  allyIds: WorldNationId[];
  friendIds: WorldNationId[];
} {
  const nation = WORLD_NATIONS[nationId];
  const allyIds = allyIdsFor(nationId);
  const allySet = new Set<string>(allyIds);
  const friendIds = nation.friends.filter((id) => !allySet.has(id));
  const companiesInTerritory = NPC_COMPANY_BY_NATION[nationId] ? 1 : 0;
  return {
    allies: allyIds.length,
    friendlyStates: friendIds.length,
    companiesInTerritory,
    allyIds,
    friendIds,
  };
}

/** Parse `state-<nationId>` → nation id when valid. */
export function nationIdFromStateTargetId(
  targetId: string,
): WorldNationId | null {
  if (!targetId.startsWith("state-")) return null;
  const nationId = targetId.slice("state-".length);
  return isWorldNationId(nationId) ? nationId : null;
}

export function hackDifficultyToLegacy(difficulty: HackDifficulty): number {
  switch (difficulty) {
    case "easy":
      return 0.25;
    case "medium":
      return 0.5;
    case "hard":
      return 0.75;
  }
}

export function nationSizeDataStock(size: NationSize): number {
  switch (size) {
    case "small":
      return 8;
    case "medium":
      return 14;
    case "large":
      return 22;
  }
}

export function nationSizeMoney(size: NationSize): number {
  switch (size) {
    case "small":
      return 45_000;
    case "medium":
      return 90_000;
    case "large":
      return 160_000;
  }
}

/**
 * Sector preference 0–1 from economy lean + preferred industries.
 * Right sectors score higher on right-leaning nations (and vice versa).
 */
export function nationSectorAffinity(
  nationId: WorldNationId,
  sectorId: IndustrySectorId,
): number {
  const nation = WORLD_NATIONS[nationId];
  const sector = INDUSTRY_SECTORS[sectorId];
  const polarity = sector.side === "right" ? 1 : -1;
  let score = 0.5 + 0.28 * nation.economyLean * polarity;
  if (nation.preferredSectors.includes(sectorId)) {
    score += 0.22;
  }
  return Math.min(1, Math.max(0.12, Math.round(score * 1000) / 1000));
}

/** HQ founding multiplier (alpha lock). */
export const HQ_NATION_MULT = 1.5;

/**
 * nationMod from a live or static affinity (0–1).
 * Used when preference % comes from DB (Disinfo) instead of seed affinity.
 */
export function nationModFromAffinity(
  affinity: number,
  isHqNation: boolean,
): number {
  const a = Math.min(1, Math.max(0, affinity));
  return a * (isHqNation ? HQ_NATION_MULT : 1);
}

/**
 * nationMod = affinity × (HQ ? 1.5 : 1).
 * Seed/static path; live prefs use `nationModFromAffinity` + DB preference.
 */
export function nationModForSector(
  nationId: WorldNationId,
  sectorId: IndustrySectorId,
  isHqNation: boolean,
): number {
  return nationModFromAffinity(
    nationSectorAffinity(nationId, sectorId),
    isHqNation,
  );
}

export function topSectorsForNation(
  nationId: WorldNationId,
  limit = 5,
): Array<{ sectorId: IndustrySectorId; name: string; affinity: number }> {
  const ranked = Object.keys(INDUSTRY_SECTORS)
    .map((id) => {
      const sectorId = id as IndustrySectorId;
      return {
        sectorId,
        name: INDUSTRY_SECTORS[sectorId].name,
        affinity: nationSectorAffinity(nationId, sectorId),
      };
    })
    .sort((a, b) => b.affinity - a.affinity || a.name.localeCompare(b.name));
  return ranked.slice(0, Math.max(1, limit));
}

export function assertSectorId(value: string): IndustrySectorId {
  if (!isIndustrySectorId(value)) {
    throw new Error(`Unknown sector: ${value}`);
  }
  return value;
}

/** Bipolar industry sectors (Entrepeniour alpha — 20, no liberal third pole). */

export const INDUSTRY_SIDES = ["right", "left"] as const;
export type IndustrySide = (typeof INDUSTRY_SIDES)[number];

export const INDUSTRY_SECTOR_IDS = [
  "fossil_energy",
  "defense",
  "mining",
  "agribusiness",
  "tobacco",
  "private_healthcare",
  "automotive",
  "banking",
  "real_estate",
  "insurance",
  "renewable_energy",
  "software",
  "recycling",
  "food_processing",
  "pharma_generics",
  "consumer_electronics",
  "logistics",
  "telecom",
  "adult_entertainment",
  "media",
] as const;

export type IndustrySectorId = (typeof INDUSTRY_SECTOR_IDS)[number];

export interface IndustrySector {
  id: IndustrySectorId;
  name: string;
  side: IndustrySide;
}

export const INDUSTRY_SECTORS: Record<IndustrySectorId, IndustrySector> = {
  fossil_energy: {
    id: "fossil_energy",
    name: "Energy (fossil)",
    side: "right",
  },
  defense: { id: "defense", name: "Defense", side: "right" },
  mining: { id: "mining", name: "Mining", side: "right" },
  agribusiness: { id: "agribusiness", name: "Agribusiness", side: "right" },
  tobacco: { id: "tobacco", name: "Tobacco", side: "right" },
  private_healthcare: {
    id: "private_healthcare",
    name: "Private Healthcare",
    side: "right",
  },
  automotive: { id: "automotive", name: "Automotive", side: "right" },
  banking: { id: "banking", name: "Banking", side: "right" },
  real_estate: { id: "real_estate", name: "Real Estate", side: "right" },
  insurance: { id: "insurance", name: "Insurance", side: "right" },
  renewable_energy: {
    id: "renewable_energy",
    name: "Energy (renewable)",
    side: "left",
  },
  software: { id: "software", name: "Software", side: "left" },
  recycling: { id: "recycling", name: "Recycling", side: "left" },
  food_processing: {
    id: "food_processing",
    name: "Food Processing",
    side: "left",
  },
  pharma_generics: {
    id: "pharma_generics",
    name: "Pharma Generics",
    side: "left",
  },
  consumer_electronics: {
    id: "consumer_electronics",
    name: "Consumer Electronics",
    side: "left",
  },
  logistics: { id: "logistics", name: "Logistics", side: "left" },
  telecom: { id: "telecom", name: "Telecom", side: "left" },
  adult_entertainment: {
    id: "adult_entertainment",
    name: "Adult Entertainment",
    side: "left",
  },
  media: { id: "media", name: "Media", side: "left" },
};

export const INDUSTRY_SECTOR_LIST: IndustrySector[] = INDUSTRY_SECTOR_IDS.map(
  (id) => INDUSTRY_SECTORS[id],
);

export const RIGHT_SECTORS = INDUSTRY_SECTOR_LIST.filter((s) => s.side === "right");
export const LEFT_SECTORS = INDUSTRY_SECTOR_LIST.filter((s) => s.side === "left");

export function isIndustrySectorId(value: string): value is IndustrySectorId {
  return (INDUSTRY_SECTOR_IDS as readonly string[]).includes(value);
}

/**
 * GlobalNews23 — read-only geopolitics feed (alpha).
 * No map, no disinformation (beta).
 */

import type { IndustrySectorId } from "./sectors.js";
import type { WorldNationId } from "./world.js";

export interface GlobalNewsNationCard {
  id: WorldNationId;
  name: string;
  size: string;
  hackDifficulty: string;
  bloc: string;
  axes: {
    economy: string;
    power: string;
    foreign: string;
  };
  topSectors: Array<{
    sectorId: IndustrySectorId;
    name: string;
    affinity: number;
  }>;
  friends: Array<{ id: WorldNationId; name: string }>;
  rivals: Array<{ id: WorldNationId; name: string }>;
}

export interface GlobalNewsHeadline {
  id: string;
  kind: "bloc" | "affinity" | "friendship" | "rivalry";
  title: string;
  body: string;
  nationIds: WorldNationId[];
}

export interface GlobalNews23StatusResponse {
  installed: boolean;
  brand: "GlobalNews23";
  nations: GlobalNewsNationCard[];
  headlines: GlobalNewsHeadline[];
  gameDayUtc: string;
  note: string;
}

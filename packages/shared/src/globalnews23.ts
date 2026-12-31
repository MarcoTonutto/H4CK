/**
 * GlobalNews23 — geopolitics desk + live product preferences (Disinfo MVP).
 */

import type { IndustrySectorId } from "./sectors.js";
import type { WorldNationId } from "./world.js";

export interface GlobalNewsProductPref {
  sectorId: IndustrySectorId;
  name: string;
  /** Public preference 0–100%. */
  preferencePct: number;
  /** Affinity 0–1 (= preferencePct / 100). */
  affinity: number;
}

export interface GlobalNewsNationCard {
  id: WorldNationId;
  name: string;
  size: string;
  hackDifficulty: string;
  /** Narrative seed group. Live alliance name is `allianceName`. */
  bloc: string;
  /** Live alliance from current tastes. "No alliance" when the nation stands alone. */
  allianceName: string;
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
  /** Full public product preference table (all 20 sectors). */
  products?: GlobalNewsProductPref[];
  allies: Array<{ id: WorldNationId; name: string }>;
  friends: Array<{ id: WorldNationId; name: string }>;
  indifferent: Array<{ id: WorldNationId; name: string }>;
  enemies: Array<{ id: WorldNationId; name: string }>;
  /** Same nations as `enemies`. Kept so older desk readers still see the list. */
  rivals: Array<{ id: WorldNationId; name: string }>;
  /**
   * Active Block Services effects on this nation (H4CK).
   * Null when none; used for a simple atlas indicator.
   */
  servicesBlock?: {
    activeCount: number;
    incomeMult: number;
    expiresAt: string | null;
  } | null;
  /**
   * Active Electoral Interference climate on this nation (H4CK).
   * Public desk signal; the ×2 Disinfo buff itself stays attacker-scoped.
   */
  electoralInterference?: {
    activeCount: number;
    expiresAt: string | null;
  } | null;
}

export interface GlobalNewsHeadline {
  id: string;
  kind: "bloc" | "affinity" | "friendship" | "rivalry" | "jackpot" | "relation";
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

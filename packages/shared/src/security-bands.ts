/**
 * NPC/company security bands, seeded world available money, and pyramid check.
 */

/**
 * Security bands for seeded NPC / company targets (pyramid: more soft, fewer elite).
 * NPC bands use absolute Sec; company bands use Sec = 100 + prod.
 */
export const SECURITY_BAND_IDS = [
  "soft",
  "easy",
  "mid",
  "hard",
  "elite",
] as const;
export type SecurityBandId = (typeof SECURITY_BAND_IDS)[number];

/** NPC absolute-Sec band edges (inclusive max via next min). */
export const NPC_SECURITY_BANDS: Record<
  SecurityBandId,
  { minSec: number; maxSec: number }
> = {
  soft: { minSec: 1, maxSec: 3 },
  easy: { minSec: 4, maxSec: 7 },
  mid: { minSec: 8, maxSec: 14 },
  hard: { minSec: 15, maxSec: 29 },
  elite: { minSec: 30, maxSec: 9999 },
};

/** Company Sec = 100+prod band edges. */
export const COMPANY_SECURITY_BANDS: Record<
  SecurityBandId,
  { minSec: number; maxSec: number }
> = {
  soft: { minSec: 100, maxSec: 109 },
  easy: { minSec: 110, maxSec: 129 },
  mid: { minSec: 130, maxSec: 169 },
  hard: { minSec: 170, maxSec: 249 },
  elite: { minSec: 250, maxSec: 9999 },
};

/**
 * Deterministic available money for seeded world NPCs / NPC companies.
 * Linear in Sec between population min/max (seed pyramid extremes).
 * Scam reads this (or synced `world_targets.money`); balances never drop on scam.
 */
export const NPC_AVAILABLE_MONEY_MIN = 1_000;
export const NPC_AVAILABLE_MONEY_MAX = 100_000;
/** Sec at money floor (soft band min / parking-meter seed). */
export const NPC_MONEY_SEC_MIN = NPC_SECURITY_BANDS.soft.minSec;
/** Sec at money ceiling (elite seed IndustrialPLC = 40). */
export const NPC_MONEY_SEC_MAX = 40;

export const COMPANY_AVAILABLE_MONEY_MIN = 5_000_000;
export const COMPANY_AVAILABLE_MONEY_MAX = 100_000_000;
/** Sec at company money floor (soft band min = 100+prod). */
export const COMPANY_MONEY_SEC_MIN = COMPANY_SECURITY_BANDS.soft.minSec;
/** Sec at company money ceiling (elite seed Aetherion = 320). */
export const COMPANY_MONEY_SEC_MAX = 320;

/**
 * Strongest seeded person NPC (provisional label). Sec matches Firewall
 * axis at server level 10 (`round(10 × 1.2^10)` ≈ 62). Fixed money 500k —
 * still non-depletable; money outside the 1k–100k Sec lerp.
 */
export const HARDENED_RACK_NPC_ID = "npc-hardened-rack";
export const HARDENED_RACK_NPC_LABEL = "HardenedRack_NPC";
/** Same as `Math.round(axisStat(true, 10))`. */
export const HARDENED_RACK_NPC_SEC = 62;
export const HARDENED_RACK_NPC_MONEY = 500_000;

/**
 * Softest tutorial person NPC (Gambero first Steal/Scam). Absolute Sec 1
 * (soft band floor). During an unfinished Gambero tutorial, Steal (and Steal
 * duration curve hacks) on this id use a fixed 10 seconds; after tutorial
 * `done`, normal person floors apply. Scam money fixed at 10, non-depletable
 * like other person NPCs.
 */
export const DUNA_THE_DOG_NPC_ID = "npc-duna-the-dog";
export const DUNA_THE_DOG_NPC_LABEL = "DunaTheDog";
export const DUNA_THE_DOG_NPC_SEC = 1;
export const DUNA_THE_DOG_NPC_MONEY = 10;
/**
 * Fixed Steal duration for {@link DUNA_THE_DOG_NPC_ID} while Gambero tutorial
 * is in progress (milliseconds). Not used after onboarding step `done`.
 */
export const DUNA_THE_DOG_STEAL_DURATION_MS = 10_000;

/** Per-id money overrides for seeded person NPCs (skip Sec lerp). */
export const WORLD_NPC_MONEY_OVERRIDES: Readonly<Record<string, number>> = {
  [HARDENED_RACK_NPC_ID]: HARDENED_RACK_NPC_MONEY,
  [DUNA_THE_DOG_NPC_ID]: DUNA_THE_DOG_NPC_MONEY,
};

/**
 * Per-id Steal duration overrides (ms) for Gambero tutorial only.
 * Callers must pass `tutorialInProgress: true` (see
 * {@link worldNpcStealDurationMsOverride}).
 */
export const WORLD_NPC_STEAL_DURATION_MS_OVERRIDES: Readonly<
  Record<string, number>
> = {
  [DUNA_THE_DOG_NPC_ID]: DUNA_THE_DOG_STEAL_DURATION_MS,
};

/**
 * Fixed Steal duration in ms for a world target id during Gambero tutorial,
 * or null if the normal Steal curve / person floor applies.
 * After tutorial `done` (or without `tutorialInProgress`), always null.
 * Running jobs keep the `ends_at` baked at start; this only affects new jobs
 * and estimates.
 */
export function worldNpcStealDurationMsOverride(
  targetId: string | undefined | null,
  opts?: { tutorialInProgress?: boolean },
): number | null {
  if (!opts?.tutorialInProgress) return null;
  if (!targetId) return null;
  const ms = WORLD_NPC_STEAL_DURATION_MS_OVERRIDES[targetId];
  if (typeof ms === "number" && Number.isFinite(ms) && ms >= 1) {
    return Math.floor(ms);
  }
  return null;
}

function lerpIntClamped(
  sec: number,
  secMin: number,
  secMax: number,
  moneyMin: number,
  moneyMax: number,
): number {
  const s = Math.max(1, Math.floor(sec));
  const span = Math.max(1, secMax - secMin);
  const t = Math.min(1, Math.max(0, (s - secMin) / span));
  return Math.round(moneyMin + t * (moneyMax - moneyMin));
}

/** Available money for a person NPC from absolute Sec (monotonic lerp). */
export function worldNpcAvailableMoney(secRating: number): number {
  return lerpIntClamped(
    secRating,
    NPC_MONEY_SEC_MIN,
    NPC_MONEY_SEC_MAX,
    NPC_AVAILABLE_MONEY_MIN,
    NPC_AVAILABLE_MONEY_MAX,
  );
}

/**
 * Person NPC scam/sync balance: fixed override by id when present,
 * otherwise Sec lerp. Never depletes on scam.
 */
export function worldNpcTargetAvailableMoney(
  targetId: string,
  secRating: number,
): number {
  const fixed = WORLD_NPC_MONEY_OVERRIDES[targetId];
  if (typeof fixed === "number" && Number.isFinite(fixed)) {
    return Math.floor(fixed);
  }
  return worldNpcAvailableMoney(secRating);
}

/** Available money for a seeded NPC company from Sec = 100+prod. */
export function worldCompanyAvailableMoney(secRating: number): number {
  return lerpIntClamped(
    secRating,
    COMPANY_MONEY_SEC_MIN,
    COMPANY_MONEY_SEC_MAX,
    COMPANY_AVAILABLE_MONEY_MIN,
    COMPANY_AVAILABLE_MONEY_MAX,
  );
}

export function securityBandForNpc(sec: number): SecurityBandId {
  const s = Math.max(1, Math.floor(sec));
  if (s <= NPC_SECURITY_BANDS.soft.maxSec) return "soft";
  if (s <= NPC_SECURITY_BANDS.easy.maxSec) return "easy";
  if (s <= NPC_SECURITY_BANDS.mid.maxSec) return "mid";
  if (s <= NPC_SECURITY_BANDS.hard.maxSec) return "hard";
  return "elite";
}

export function securityBandForCompany(sec: number): SecurityBandId {
  const s = Math.max(1, Math.floor(sec));
  if (s <= COMPANY_SECURITY_BANDS.soft.maxSec) return "soft";
  if (s <= COMPANY_SECURITY_BANDS.easy.maxSec) return "easy";
  if (s <= COMPANY_SECURITY_BANDS.mid.maxSec) return "mid";
  if (s <= COMPANY_SECURITY_BANDS.hard.maxSec) return "hard";
  return "elite";
}

/** True when band counts form a soft→elite pyramid (non-increasing). */
export function isSecurityPyramid(
  counts: Partial<Record<SecurityBandId, number>>,
): boolean {
  const seq = SECURITY_BAND_IDS.map((id) => counts[id] ?? 0);
  for (let i = 1; i < seq.length; i++) {
    if (seq[i]! > seq[i - 1]!) return false;
  }
  return seq[0]! > 0 && SECURITY_BAND_IDS.every((id) => (counts[id] ?? 0) >= 1);
}

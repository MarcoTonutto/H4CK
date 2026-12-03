/**
 * Disinformation MVP (Marco 2026-12-03).
 * Shift from held nation-state packets; fail heat like other hacks (×≤1.5 Sec soft on strong nations).
 * Hit duration matches scam-on-state: max(120m, steal_raw × 2.5), steal_raw = 120×Sec/V.
 */

import {
  INDUSTRY_SECTOR_IDS,
  type IndustrySectorId,
} from "./sectors.js";
import {
  WORLD_NATION_LIST,
  type WorldNationId,
} from "./world.js";

/** Soft data soft-cap for shift curve (≥ this → ~1% points). */
export const DISINFO_DATA_SOFT_CAP = 1000;

/** Minimum shift with 0 data held on that nation (percent points). */
export const DISINFO_SHIFT_FLOOR_PCT = 0.001;

/** Daily UTC random drift magnitude per product (± this), percent points. */
export const DISINFO_DAILY_DRIFT_PCT = 0.1;

/** Soft success difficulty mult on strongest nations (weakest = 1). */
export const DISINFO_STRENGTH_MULT_MAX = 1.5;

/** How many most-similar nations become friends (display / GlobalNews23). */
export const DISINFO_FRIEND_TOP_K = 4;

export type DisinfoDirection = "up" | "down";

/**
 * Shift amplitude in preference percent-points from data held on that nation:
 * `0.001 + 0.999 * sqrt(min(data, 1000) / 1000)`.
 */
export function disinfoShiftPct(dataQty: number): number {
  const d = Math.min(
    DISINFO_DATA_SOFT_CAP,
    Math.max(0, Number.isFinite(dataQty) ? dataQty : 0),
  );
  return (
    DISINFO_SHIFT_FLOOR_PCT +
    (1 - DISINFO_SHIFT_FLOOR_PCT) *
      Math.sqrt(d / DISINFO_DATA_SOFT_CAP)
  );
}

/** Clamp preference to 0–100%. */
export function clampPreferencePct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

export function applyDisinfoShift(
  preferencePct: number,
  direction: DisinfoDirection,
  shiftPct: number,
): number {
  const delta = direction === "up" ? shiftPct : -shiftPct;
  return clampPreferencePct(preferencePct + delta);
}

/** Affinity 0–1 used by nationMod / Products overlay. */
export function affinityFromPreferencePct(preferencePct: number): number {
  return clampPreferencePct(preferencePct) / 100;
}

/**
 * Soft Sec multiplier for disinfo success: 1.0 (weakest) → 1.5 (strongest).
 * `power` = geopolitics temp power for the target nation.
 */
export function disinfoStrengthMult(
  power: number,
  minPower: number,
  maxPower: number,
): number {
  const p = Math.max(0, power);
  const lo = Math.min(minPower, maxPower);
  const hi = Math.max(minPower, maxPower);
  if (hi <= lo) return 1;
  const t = Math.min(1, Math.max(0, (p - lo) / (hi - lo)));
  return 1 + (DISINFO_STRENGTH_MULT_MAX - 1) * t;
}

/** Min/max nation power across the seeded 23 (for strength mult). */
export function nationPowerBounds(
  powers: ReadonlyMap<WorldNationId, number> | ReadonlyArray<[WorldNationId, number]>,
): { min: number; max: number } {
  const values: number[] = Array.isArray(powers)
    ? powers.map((entry) => entry[1])
    : [...powers.values()];
  if (values.length === 0) return { min: 1, max: 1 };
  let min = values[0]!;
  let max = values[0]!;
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return { min, max };
}

/**
 * Preference similarity in [0, 1]:
 * `1 − mean(|prefA − prefB|) / 100` across all 20 products.
 */
export function preferenceSimilarity(
  a: readonly number[],
  b: readonly number[],
): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return 0;
  let sumAbs = 0;
  for (let i = 0; i < n; i++) {
    sumAbs += Math.abs((a[i] ?? 0) - (b[i] ?? 0));
  }
  return Math.min(1, Math.max(0, 1 - sumAbs / n / 100));
}

/** @deprecated Prefer preferenceSimilarity (L1 mean). Kept for smoke parity. */
export function cosineSimilarity(
  a: readonly number[],
  b: readonly number[],
): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < n; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  if (na <= 0 || nb <= 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/**
 * Friends from preference-vector similarity (L1 mean):
 * each nation gets the top-K most similar others (stable id tie-break).
 * GlobalNews23 friends list uses this; seed rivals stay narrative-only.
 */
export function deriveFriendsFromPrefs(
  prefsByNation: ReadonlyMap<
    WorldNationId,
    ReadonlyMap<IndustrySectorId, number>
  >,
  opts?: { topK?: number },
): Map<WorldNationId, WorldNationId[]> {
  const topK = Math.max(1, opts?.topK ?? DISINFO_FRIEND_TOP_K);
  const ids = WORLD_NATION_LIST.map((n) => n.id);
  const vectors = new Map<WorldNationId, number[]>();
  for (const id of ids) {
    const row = prefsByNation.get(id);
    vectors.set(
      id,
      INDUSTRY_SECTOR_IDS.map((sid) => row?.get(sid) ?? 50),
    );
  }

  const out = new Map<WorldNationId, WorldNationId[]>();
  for (const id of ids) {
    const self = vectors.get(id)!;
    const ranked = ids
      .filter((other) => other !== id)
      .map((other) => ({
        id: other,
        sim: preferenceSimilarity(self, vectors.get(other)!),
      }))
      .sort(
        (a, b) =>
          b.sim - a.sim || a.id.localeCompare(b.id),
      );
    out.set(
      id,
      ranked.slice(0, topK).map((r) => r.id),
    );
  }
  return out;
}

/** Random daily drift delta in ±DISINFO_DAILY_DRIFT_PCT. */
export function randomDailyDriftPct(rng: () => number = Math.random): number {
  const u = Math.min(1, Math.max(0, rng()));
  return (u * 2 - 1) * DISINFO_DAILY_DRIFT_PCT;
}

/**
 * Traffic-light bands for H4CK target-list estimate icons (time + success).
 * Values come from server estimates already (effects folded in); this module
 * only maps those numbers to green / yellow / red.
 */

export type HackEstimateBand = "green" | "yellow" | "red";

/** Duration under this → green (exclusive). */
export const HACK_ETA_GREEN_MAX_MS = 30 * 60 * 1000;
/** Duration from green max up to this inclusive → yellow; above → red. */
export const HACK_ETA_YELLOW_MAX_MS = 3 * 60 * 60 * 1000;

/** Rounded success percent ≥ this → green. */
export const HACK_SUCCESS_GREEN_MIN_CHANCE = 0.8;
/**
 * Rounded success percent ≥ this and below green → yellow; below → red.
 * Aligns with AI Agents mid/easy cutoffs for the same rounded percent.
 */
export const HACK_SUCCESS_YELLOW_MIN_CHANCE = 0.5;

/**
 * Map planned job duration to a traffic-light band.
 * Green under 30 minutes; yellow from 30 minutes through 3 hours; red above.
 */
export function hackEtaBand(durationMs: number): HackEstimateBand {
  const ms = Number.isFinite(durationMs) ? Math.max(0, durationMs) : 0;
  if (ms < HACK_ETA_GREEN_MAX_MS) return "green";
  if (ms <= HACK_ETA_YELLOW_MAX_MS) return "yellow";
  return "red";
}

/**
 * Map success chance (0–1) to a traffic-light band using the rounded percent.
 * Green from 80% up; yellow 50%–79%; red under 50%.
 */
export function hackSuccessBand(successChance: number): HackEstimateBand {
  const raw = Number.isFinite(successChance) ? successChance : 0;
  const p = Math.max(0, Math.min(100, Math.round(raw * 100)));
  if (p >= HACK_SUCCESS_GREEN_MIN_CHANCE * 100) return "green";
  if (p >= HACK_SUCCESS_YELLOW_MIN_CHANCE * 100) return "yellow";
  return "red";
}

/**
 * Shared helper: both bands from one estimate preview.
 */
export function hackEstimateBands(opts: {
  durationMs: number;
  successChance: number;
}): { eta: HackEstimateBand; success: HackEstimateBand } {
  return {
    eta: hackEtaBand(opts.durationMs),
    success: hackSuccessBand(opts.successChance),
  };
}

/**
 * AI Agents risk-band targeting from success chance (and deprecated Sec-ratio helpers).
 */

import type { AiAgentRiskBand } from "./ai-agents.js";
import type { HackType, TargetKind } from "./hack-types.js";
import type { SecurityBandId } from "./security-bands.js";
import {
  actionSuccessPercent,
  hackTimeFloorMinutes,
  stealMinutes,
} from "./hack.js";
import { NPC_SECURITY_BANDS } from "./security-bands.js";
import { NO_SERVER_AXIS_STAT } from "./serverhub.js";

/**
 * @deprecated Legacy AI risk → absolute NPC/company band ids (pre chance-band pick).
 */
export function securityBandsForAiRisk(
  risk: AiAgentRiskBand,
): SecurityBandId[] {
  if (risk === "easy") return ["soft", "easy"];
  if (risk === "mid") return ["mid"];
  return ["hard", "elite"];
}

/**
 * AI Agents risk targeting by success % (same formula as manual H4CK UI).
 *
 * Contiguous integer-% bands:
 * - **easy**: rounded success ≥ **80%**
 * - **mid**: **50%** ≤ rounded success &lt; **80%**
 * - **hard**: **30%** ≤ rounded success &lt; **50%**, and steal duration &lt; {@link AI_HARD_STEAL_MAX_DAYS} days
 * - below **30%**: discarded
 *
 * Chance source = same formula as manual UI for that action
 * ({@link actionSuccessChance} / {@link hackSuccessChance}; no steal floor).
 */
/** @deprecated Sec-vs-Power easy window — replaced by chance bands. */
export const AI_EASY_SEC_RATIO = 0.5;
/** @deprecated */
export const AI_EASY_SEC_ABS_MAX = NPC_SECURITY_BANDS.easy.maxSec;
/** @deprecated */
export const AI_PEER_SEC_RATIO_LO = 0.75;
/** @deprecated */
export const AI_PEER_SEC_RATIO_HI = 1.25;
/** @deprecated Raw hard gate alias — prefer {@link AI_RISK_HARD_MIN_CHANCE}. */
export const AI_HARD_MIN_SUCCESS_CHANCE = 0.3;

export const AI_HARD_STEAL_MAX_DAYS = 5;
/** Easy band: rounded success percent ≥ this (inclusive). */
export const AI_RISK_EASY_MIN_CHANCE = 0.8;
/** Mid band lower bound (inclusive); upper is exclusive {@link AI_RISK_EASY_MIN_CHANCE}. */
export const AI_RISK_MID_MIN_CHANCE = 0.5;
/** Hard band lower bound (inclusive); upper is exclusive {@link AI_RISK_MID_MIN_CHANCE}. */
export const AI_RISK_HARD_MIN_CHANCE = 0.3;

/** @deprecated Prefer chance-band eligibility. */
export function aiEasySecMax(attackerPower: number): number {
  const p = Math.max(NO_SERVER_AXIS_STAT, attackerPower);
  return Math.max(AI_EASY_SEC_ABS_MAX, Math.floor(p * AI_EASY_SEC_RATIO));
}

/** @deprecated Prefer chance-band eligibility. */
export function aiPeerSecRange(attackerPower: number): {
  minSec: number;
  maxSec: number;
} {
  const p = Math.max(NO_SERVER_AXIS_STAT, attackerPower);
  return {
    minSec: Math.max(1, Math.floor(p * AI_PEER_SEC_RATIO_LO)),
    maxSec: Math.max(1, Math.ceil(p * AI_PEER_SEC_RATIO_HI)),
  };
}

/**
 * Map a rounded success percent to an AI risk band, or null if discarded (&lt; 30%).
 * Boundaries: 80+ → easy; 50–79 → mid; 30–49 → hard.
 */
export function aiRiskBandForSuccessPercent(
  successPercent: number,
): AiAgentRiskBand | null {
  const p = Math.max(0, Math.min(100, Math.round(successPercent)));
  if (p >= AI_RISK_EASY_MIN_CHANCE * 100) return "easy";
  if (p >= AI_RISK_MID_MIN_CHANCE * 100) return "mid";
  if (p >= AI_RISK_HARD_MIN_CHANCE * 100) return "hard";
  return null;
}

export function isAiRiskTargetEligible(opts: {
  risk: AiAgentRiskBand;
  secTarget: number;
  attackerPower: number;
  attackerSpeed: number;
  targetKind: TargetKind;
  /** Action whose UI success % drives the band (same raw formula for all). */
  hackType: HackType;
}): boolean {
  const sec = Math.max(1, Math.floor(opts.secTarget));
  const pct = actionSuccessPercent(
    opts.attackerPower,
    sec,
    opts.hackType,
  );
  const band = aiRiskBandForSuccessPercent(pct);
  if (band !== opts.risk) return false;
  if (opts.risk === "hard") {
    const floor = hackTimeFloorMinutes(opts.targetKind);
    const stealMin = stealMinutes(sec, opts.attackerSpeed, floor);
    if (stealMin >= AI_HARD_STEAL_MAX_DAYS * 24 * 60) return false;
  }
  return true;
}

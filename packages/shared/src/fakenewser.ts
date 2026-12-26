/**
 * FakeNewser: nation-only disinformation jobs moved out of H4CK.
 * Store unlock price is the only new number. Hack costs, times, and
 * effects stay on the existing H4CK constants.
 */

import type { HackJobView, HackTarget } from "./hack.js";

/** OS app id for FakeNewser. */
export const FAKENEWSER_APP_ID = "fakenewser" as const;

/** Store unlock. Marco 2026-12-26. */
export const FAKENEWSER_PRICE = 5_000_000;

/** Manual nation-only jobs that start from FakeNewser, not H4CK. */
export const FAKENEWSER_HACK_TYPES = [
  "disinfo",
  "block_services",
  "electoral_interference",
] as const;

export type FakeNewserHackType = (typeof FAKENEWSER_HACK_TYPES)[number];

export function isFakeNewserHackType(
  hackType: string,
): hackType is FakeNewserHackType {
  return (FAKENEWSER_HACK_TYPES as readonly string[]).includes(hackType);
}

export interface FakeNewserStatusResponse {
  installed: boolean;
  money: number;
  tracking: number;
  policeLockUntil: string | null;
  activeJobs: HackJobView[];
  manualHackSlotCap: number;
  manualHackSlotsUsed: number;
  nations: HackTarget[];
}

export interface StartFakeNewserRequest {
  hackType: FakeNewserHackType;
  targetId: string;
  sectorId?: string;
  direction?: "up" | "down";
}

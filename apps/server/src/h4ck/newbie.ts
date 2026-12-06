import {
  NEWBIE_DATA_THRESHOLD,
  NEWBIE_POWER_LEVEL_EXIT,
  NEWBIE_PROTECTION_DAYS,
} from "@h4ck/shared";
import { getGlobalClock } from "../clock.js";

/**
 * Game-day count since account creation (UTC midnight boundaries).
 * Day 0 = created on the current game day.
 */
export function playDaysSince(
  createdAt: Date,
  now: Date = new Date(),
): number {
  const createdDay = Date.UTC(
    createdAt.getUTCFullYear(),
    createdAt.getUTCMonth(),
    createdAt.getUTCDate(),
  );
  const nowDay = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  return Math.max(0, Math.floor((nowDay - createdDay) / 86_400_000));
}

export interface NewbieShieldInput {
  totalData: number;
  accountCreatedAt: Date;
  /** ServerHub CPU level (`player_state.power_level`). */
  powerLevel: number;
  now?: Date;
}

/**
 * Newbie shield (live recalculation, no stored flag).
 * Qualified while total data &lt; {@link NEWBIE_DATA_THRESHOLD}.
 * Ends at the first of: {@link NEWBIE_PROTECTION_DAYS} play days, or
 * CPU (`power_level`) &gt;= {@link NEWBIE_POWER_LEVEL_EXIT}.
 * Existing accounts re-evaluate on every check (shortened window and CPU exit apply immediately).
 */
export function isNewbieProtected(input: NewbieShieldInput): {
  protected: boolean;
  reason: string | null;
  playDays: number;
} {
  const now = input.now ?? new Date();
  const playDays = playDaysSince(input.accountCreatedAt, now);
  const powerLevel = Math.max(0, Math.floor(input.powerLevel));

  if (playDays >= NEWBIE_PROTECTION_DAYS) {
    return { protected: false, reason: null, playDays };
  }
  if (powerLevel >= NEWBIE_POWER_LEVEL_EXIT) {
    return { protected: false, reason: null, playDays };
  }
  if (input.totalData < NEWBIE_DATA_THRESHOLD) {
    return {
      protected: true,
      reason: `Newbie shield: under ${NEWBIE_DATA_THRESHOLD} data, first ${NEWBIE_PROTECTION_DAYS} days (day ${playDays + 1}), or until CPU level ${NEWBIE_POWER_LEVEL_EXIT}.`,
      playDays,
    };
  }
  return { protected: false, reason: null, playDays };
}

export function currentPlayDays(accountCreatedAt: Date): number {
  return playDaysSince(accountCreatedAt, new Date(getGlobalClock().nowUtc));
}

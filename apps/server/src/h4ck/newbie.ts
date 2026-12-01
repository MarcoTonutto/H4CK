import {
  NEWBIE_DATA_THRESHOLD,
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

/**
 * Newbie shield: protected while total data &lt; 50, until 30 play days elapse.
 * After NEWBIE_PROTECTION_DAYS of game time, always vulnerable.
 */
export function isNewbieProtected(
  totalData: number,
  accountCreatedAt: Date,
  now: Date = new Date(),
): { protected: boolean; reason: string | null; playDays: number } {
  const playDays = playDaysSince(accountCreatedAt, now);
  if (playDays >= NEWBIE_PROTECTION_DAYS) {
    return { protected: false, reason: null, playDays };
  }
  if (totalData < NEWBIE_DATA_THRESHOLD) {
    return {
      protected: true,
      reason: `Newbie shield (<${NEWBIE_DATA_THRESHOLD} data, day ${playDays}/${NEWBIE_PROTECTION_DAYS})`,
      playDays,
    };
  }
  return { protected: false, reason: null, playDays };
}

export function currentPlayDays(accountCreatedAt: Date): number {
  return playDaysSince(accountCreatedAt, new Date(getGlobalClock().nowUtc));
}

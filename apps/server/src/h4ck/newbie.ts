import {
  NEWBIE_DATA_THRESHOLD,
  NEWBIE_POWER_LEVEL_EXIT,
  NEWBIE_PROTECTION_DAYS,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { getGlobalClock } from "../clock.js";
import { query } from "../db/pool.js";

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
  /**
   * Permanent end flag (`player_state.newbie_shield_ended`).
   * Once true, the shield never returns even if data drops again.
   */
  shieldEnded?: boolean;
  now?: Date;
}

export interface NewbieShieldResult {
  protected: boolean;
  reason: string | null;
  playDays: number;
  /**
   * True when an exit condition is met and the permanent flag is not
   * yet stored. Callers must persist via {@link markNewbieShieldEnded}.
   */
  shouldMarkEnded: boolean;
}

function exitConditionsMet(input: {
  totalData: number;
  powerLevel: number;
  playDays: number;
}): boolean {
  if (input.playDays >= NEWBIE_PROTECTION_DAYS) return true;
  if (input.powerLevel >= NEWBIE_POWER_LEVEL_EXIT) return true;
  if (input.totalData >= NEWBIE_DATA_THRESHOLD) return true;
  return false;
}

/**
 * Newbie shield.
 * Qualified while total data &lt; {@link NEWBIE_DATA_THRESHOLD}, within
 * {@link NEWBIE_PROTECTION_DAYS} play days, and CPU below
 * {@link NEWBIE_POWER_LEVEL_EXIT}. Once any exit condition fires, the
 * permanent flag must be stored: dropping data below the threshold must
 * not restore protection.
 */
export function isNewbieProtected(input: NewbieShieldInput): NewbieShieldResult {
  const now = input.now ?? new Date();
  const playDays = playDaysSince(input.accountCreatedAt, now);
  const powerLevel = Math.max(0, Math.floor(input.powerLevel));
  const shieldEnded = Boolean(input.shieldEnded);

  if (shieldEnded) {
    return {
      protected: false,
      reason: null,
      playDays,
      shouldMarkEnded: false,
    };
  }

  if (
    exitConditionsMet({
      totalData: input.totalData,
      powerLevel,
      playDays,
    })
  ) {
    return {
      protected: false,
      reason: null,
      playDays,
      shouldMarkEnded: true,
    };
  }

  return {
    protected: true,
    reason: `Newbie shield: under ${NEWBIE_DATA_THRESHOLD} data, first ${NEWBIE_PROTECTION_DAYS} days (day ${playDays + 1}), or until CPU level ${NEWBIE_POWER_LEVEL_EXIT}. Once lost, gone for good.`,
    playDays,
    shouldMarkEnded: false,
  };
}

/** Persist that the newbie shield has ended (idempotent). */
export async function markNewbieShieldEnded(
  accountId: string,
  client?: PoolClient,
): Promise<void> {
  const sql = `UPDATE player_state
     SET newbie_shield_ended = TRUE, updated_at = now()
     WHERE account_id = $1 AND newbie_shield_ended = FALSE`;
  if (client) {
    await client.query(sql, [accountId]);
  } else {
    await query(sql, [accountId]);
  }
}

/** Batch persist for list/search paths. */
export async function markNewbieShieldEndedMany(
  accountIds: string[],
): Promise<void> {
  if (accountIds.length === 0) return;
  await query(
    `UPDATE player_state
     SET newbie_shield_ended = TRUE, updated_at = now()
     WHERE account_id = ANY($1::uuid[]) AND newbie_shield_ended = FALSE`,
    [accountIds],
  );
}

/**
 * Evaluate shield and persist the permanent end flag when needed.
 * Prefer this at single-target gates (start hack, spy offer).
 */
export async function resolveNewbieShield(
  accountId: string,
  input: NewbieShieldInput,
): Promise<NewbieShieldResult> {
  const result = isNewbieProtected(input);
  if (result.shouldMarkEnded) {
    await markNewbieShieldEnded(accountId);
  }
  return result;
}

export function currentPlayDays(accountCreatedAt: Date): number {
  return playDaysSince(accountCreatedAt, new Date(getGlobalClock().nowUtc));
}

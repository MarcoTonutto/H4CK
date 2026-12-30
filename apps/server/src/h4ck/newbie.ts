import {
  NEWBIE_PROTECTION_DAYS,
  NEWBIE_SERVER_LEVEL_EXIT,
  newbieServerLevelExitReached,
  type ServerAxesLevels,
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
  accountCreatedAt: Date;
  /** ServerHub upgrade levels stored on `player_state`. */
  serverLevels: ServerAxesLevels;
  /**
   * Permanent end flag (`player_state.newbie_shield_ended`).
   * Once true, the shield never returns.
   */
  shieldEnded?: boolean;
  now?: Date;
}

/**
 * Columns every shield reader selects. Expects `player_state` aliased as
 * `ps` and `accounts` aliased as `a`.
 */
export const NEWBIE_SHIELD_COLUMNS = `ps.memory_level, ps.power_level,
  ps.speed_level, ps.security_level, ps.loot_level,
  ps.newbie_shield_ended, a.created_at`;

export interface NewbieShieldRow {
  memory_level: number;
  power_level: number;
  speed_level: number;
  security_level: number;
  loot_level: number;
  newbie_shield_ended: boolean;
  created_at: Date;
}

export function newbieShieldInputFromRow(
  row: NewbieShieldRow,
  now?: Date,
): NewbieShieldInput {
  return {
    accountCreatedAt: row.created_at,
    serverLevels: {
      memoryLevel: row.memory_level,
      powerLevel: row.power_level,
      speedLevel: row.speed_level,
      securityLevel: row.security_level,
      lootLevel: row.loot_level,
    },
    shieldEnded: row.newbie_shield_ended,
    now,
  };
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

/**
 * Newbie shield.
 * Lasts until the first of {@link NEWBIE_PROTECTION_DAYS} play days or any
 * ServerHub upgrade at {@link NEWBIE_SERVER_LEVEL_EXIT}. Once an exit
 * condition fires, the permanent flag must be stored.
 */
export function isNewbieProtected(input: NewbieShieldInput): NewbieShieldResult {
  const now = input.now ?? new Date();
  const playDays = playDaysSince(input.accountCreatedAt, now);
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
    playDays >= NEWBIE_PROTECTION_DAYS ||
    newbieServerLevelExitReached(input.serverLevels)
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
    reason: `Newbie shield: lasts ${NEWBIE_PROTECTION_DAYS} days (day ${playDays + 1}) or until any ServerHub upgrade reaches level ${NEWBIE_SERVER_LEVEL_EXIT}. Once lost, gone for good.`,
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

/**
 * Store the end of the shield in the same transaction that changes server
 * levels, so lowering a level later cannot bring the shield back.
 */
export async function endNewbieShieldForServerLevels(
  accountId: string,
  levels: ServerAxesLevels,
  client: PoolClient,
): Promise<void> {
  if (newbieServerLevelExitReached(levels)) {
    await markNewbieShieldEnded(accountId, client);
  }
}

export function currentPlayDays(accountCreatedAt: Date): number {
  return playDaysSince(accountCreatedAt, new Date(getGlobalClock().nowUtc));
}

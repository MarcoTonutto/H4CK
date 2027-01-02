/**
 * B.I.T.C.H. — Ban Invasive Trackers & Clear History.
 * Store unlock; continuous scan; prepaid continuous delete + permanent upgrades.
 * Alpha: people holders only (companies/nations stay 0 until beta).
 */
import {
  BITCH_CONTINUOUS_DELETE_DURATION_MAX_HOURS,
  BITCH_CONTINUOUS_DELETE_DURATION_MIN_HOURS,
  BITCH_DELETE_UPGRADE_BASE_COST,
  BITCH_DELETE_UPGRADE_COST_MULT,
  BITCH_DELETE_UPGRADE_MAX_LEVEL,
  BITCH_PRICE,
  bitchContinuousDeleteHourlyFee,
  bitchContinuousDeletePrepaidCost,
  bitchDeleteNextUpgradeCost,
  bitchDeletePerHourRange,
  type BitchHolderCounts,
  type BitchHolderEntry,
  type BitchHolderSnapshot,
  type BitchHoldersResponse,
  type BitchStatusResponse,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { getGlobalClock } from "../clock.js";
import { pool, query } from "../db/pool.js";
import { createNotification } from "../notifications/service.js";
import { applyMoneyDelta } from "./ledger.js";
import { assertAccountNotPoliceLocked } from "./police.js";
import { isAppInstalled } from "./store.js";

const HOUR_MS = 60 * 60 * 1000;

interface SettingsRow {
  account_id: string;
  scan_enabled: boolean;
  continuous_delete_enabled: boolean;
  continuous_delete_on_at: Date | null;
  continuous_delete_ends_at: Date | null;
  continuous_delete_duration_hours: number | null;
  continuous_delete_prepaid_cost: string | null;
  continuous_delete_upgrade_level: number;
  continuous_delete_session_upgrade_level: number | null;
  last_billed_at: Date | null;
  last_delete_tick_at: Date | null;
  last_digest_at: Date | null;
  last_digest_people: number;
}

async function requireBitchInstalled(accountId: string): Promise<void> {
  const installed = await isAppInstalled(accountId, "bitch");
  if (!installed) {
    throw Object.assign(
      new Error("B.I.T.C.H. is not installed. Buy it from Store"),
      { statusCode: 403, code: "APP_NOT_INSTALLED" },
    );
  }
}

async function ensureSettings(
  client: PoolClient | typeof pool,
  accountId: string,
): Promise<SettingsRow> {
  await client.query(
    `INSERT INTO bitch_settings (account_id)
     VALUES ($1)
     ON CONFLICT DO NOTHING`,
    [accountId],
  );
  const { rows } = await client.query<SettingsRow>(
    `SELECT * FROM bitch_settings WHERE account_id = $1`,
    [accountId],
  );
  return rows[0]!;
}

function clearContinuousDeleteSql(): string {
  return `continuous_delete_enabled = FALSE,
             continuous_delete_on_at = NULL,
             continuous_delete_ends_at = NULL,
             continuous_delete_duration_hours = NULL,
             continuous_delete_prepaid_cost = NULL,
             continuous_delete_session_upgrade_level = NULL,
             last_billed_at = NULL,
             last_delete_tick_at = NULL`;
}

/**
 * Distinct foreign holders of this player's data copies (still in memory).
 * Alpha: only people (other player accounts). Companies/nations reserved for beta.
 */
export async function countForeignHolders(
  accountId: string,
): Promise<BitchHolderCounts> {
  const { rows } = await query<{ n: string }>(
    `SELECT COUNT(DISTINCT owner_account_id)::text AS n
     FROM data_packets
     WHERE subject_kind = 'player'
       AND subject_id = $1
       AND owner_account_id <> $1::uuid
       AND still_occupies_memory = TRUE`,
    [accountId],
  );
  return {
    people: Number(rows[0]?.n ?? 0),
    companies: 0,
    nations: 0,
  };
}

/**
 * Named foreign holders of this player's data, with quantities.
 * Listed BigBlackMarket packets stay with the seller (soft escrow) and count
 * toward qty; `listedQty` reports how many of those units are on the market.
 * Alpha: people only. Companies / nations stay empty until beta.
 */
export async function listForeignHolders(
  accountId: string,
): Promise<BitchHoldersResponse> {
  const { rows } = await query<{
    owner_account_id: string;
    name: string | null;
    qty: string;
    listed_qty: string;
  }>(
    `SELECT
       dp.owner_account_id,
       uf.nick AS name,
       COALESCE(SUM(dp.qty), 0)::text AS qty,
       COALESCE(
         SUM(
           CASE
             WHEN ml.id IS NOT NULL THEN dp.qty
             ELSE 0
           END
         ),
         0
       )::text AS listed_qty
     FROM data_packets dp
     LEFT JOIN userfaces_profiles uf
       ON uf.account_id = dp.owner_account_id
     JOIN accounts owner ON owner.id = dp.owner_account_id
       AND owner.anonymized_at IS NULL
     LEFT JOIN market_listings ml
       ON ml.packet_id = dp.id
      AND ml.status = 'active'
     WHERE dp.subject_kind = 'player'
       AND dp.subject_id = $1
       AND dp.owner_account_id <> $1::uuid
       AND dp.still_occupies_memory = TRUE
     GROUP BY dp.owner_account_id, uf.nick
     ORDER BY SUM(dp.qty) DESC, uf.nick ASC NULLS LAST`,
    [accountId],
  );

  const holders: BitchHolderEntry[] = rows.map((row) => ({
    kind: "person",
    id: row.owner_account_id,
    name: row.name?.trim() ? row.name : "Unknown player",
    qty: Number(row.qty),
    listedQty: Number(row.listed_qty),
  }));
  const totalQty = holders.reduce((sum, h) => sum + h.qty, 0);
  return { holders, totalQty };
}

async function upsertDailySnapshot(
  accountId: string,
  dayUtc: string,
  holders: BitchHolderCounts,
): Promise<void> {
  await query(
    `INSERT INTO bitch_holder_snapshots (
       account_id, day_utc, people, companies, nations
     ) VALUES ($1, $2::date, $3, $4, $5)
     ON CONFLICT (account_id, day_utc) DO UPDATE SET
       people = EXCLUDED.people,
       companies = EXCLUDED.companies,
       nations = EXCLUDED.nations`,
    [
      accountId,
      dayUtc,
      holders.people,
      holders.companies,
      holders.nations,
    ],
  );
}

async function listHistory(
  accountId: string,
  limit = 60,
): Promise<BitchHolderSnapshot[]> {
  const { rows } = await query<{
    day_utc: Date;
    people: number;
    companies: number;
    nations: number;
  }>(
    `SELECT day_utc, people, companies, nations
     FROM bitch_holder_snapshots
     WHERE account_id = $1
     ORDER BY day_utc ASC
     LIMIT $2`,
    [accountId, limit],
  );
  return rows.map((r) => ({
    dayUtc:
      r.day_utc instanceof Date
        ? r.day_utc.toISOString().slice(0, 10)
        : String(r.day_utc).slice(0, 10),
    people: r.people,
    companies: r.companies,
    nations: r.nations,
  }));
}

async function refreshOwnerMemory(
  client: PoolClient,
  ownerId: string,
): Promise<void> {
  const { rows } = await client.query<{ used: string }>(
    `SELECT COALESCE(SUM(qty), 0)::text AS used
     FROM data_packets
     WHERE owner_account_id = $1
       AND still_occupies_memory = TRUE`,
    [ownerId],
  );
  await client.query(
    `UPDATE player_state
     SET memory_used = $2,
         updated_at = now()
     WHERE account_id = $1`,
    [ownerId, Number(rows[0]?.used ?? 0)],
  );
}

/**
 * Remove up to `want` data about `subjectAccountId` from packets other players
 * hold. Showcased packets are never touched. Packets are drawn at random, and
 * the last one keeps whatever the roll does not need. The caller passes a
 * positive `want`. Returns the data removed.
 */
async function removeForeignData(
  client: PoolClient,
  subjectAccountId: string,
  want: number,
): Promise<number> {
  // Every packet holds at least 1 data, so `want` packets can fill the roll.
  const { rows: packets } = await client.query<{
    id: string;
    owner_account_id: string;
    qty: number;
    reserved_by_virus_id: string | null;
  }>(
    `SELECT id, owner_account_id, qty, reserved_by_virus_id
     FROM data_packets
     WHERE subject_kind = 'player'
       AND subject_id = $1
       AND owner_account_id <> $1::uuid
       AND showcased = FALSE
     ORDER BY random()
     LIMIT $2
     FOR UPDATE SKIP LOCKED`,
    [subjectAccountId, want],
  );

  let remaining = want;
  const owners = new Set<string>();
  for (const packet of packets) {
    if (remaining <= 0) break;
    const take = Math.min(packet.qty, remaining);
    if (take === packet.qty) {
      await client.query(`DELETE FROM data_packets WHERE id = $1`, [packet.id]);
    } else {
      await client.query(
        `UPDATE data_packets SET qty = qty - $2 WHERE id = $1`,
        [packet.id, take],
      );
      // A listing sells a fixed quantity, so it cannot outlive a smaller packet.
      await client.query(
        `UPDATE market_listings SET status = 'cancelled'
         WHERE packet_id = $1 AND status = 'active'`,
        [packet.id],
      );
    }
    if (packet.reserved_by_virus_id) {
      // The virus keeps its own count of the data it is disguised as.
      await client.query(
        `UPDATE viruses
         SET disguise_data_qty = GREATEST(0, disguise_data_qty - $2),
             updated_at = now()
         WHERE id = $1`,
        [packet.reserved_by_virus_id, take],
      );
    }
    owners.add(packet.owner_account_id);
    remaining -= take;
  }

  for (const ownerId of owners) {
    await refreshOwnerMemory(client, ownerId);
  }
  return want - remaining;
}

function randomDeleteCount(min: number, max: number): number {
  const lo = Math.max(0, Math.floor(min));
  const hi = Math.max(lo, Math.floor(max));
  const span = hi - lo + 1;
  return lo + Math.floor(Math.random() * span);
}

function buildConstants(
  upgradeLevel: number,
  sessionLevel: number | null,
): BitchStatusResponse["constants"] {
  const permanent = bitchDeletePerHourRange(upgradeLevel);
  const sessionLv = sessionLevel ?? upgradeLevel;
  const session = bitchDeletePerHourRange(sessionLv);
  const nextUpgradeCost = bitchDeleteNextUpgradeCost(upgradeLevel);
  const next =
    nextUpgradeCost == null
      ? null
      : bitchDeletePerHourRange(upgradeLevel + 1);
  return {
    unlockPrice: BITCH_PRICE,
    hourlyFee: bitchContinuousDeleteHourlyFee(upgradeLevel),
    nextUpgradeCost,
    nextHourlyFee:
      next == null ? null : bitchContinuousDeleteHourlyFee(upgradeLevel + 1),
    nextDeletePerHourMin: next?.min ?? null,
    nextDeletePerHourMax: next?.max ?? null,
    upgradeMaxLevel: BITCH_DELETE_UPGRADE_MAX_LEVEL,
    deletePerHourMin: permanent.min,
    deletePerHourMax: permanent.max,
    sessionDeletePerHourMin: session.min,
    sessionDeletePerHourMax: session.max,
    durationMinHours: BITCH_CONTINUOUS_DELETE_DURATION_MIN_HOURS,
    durationMaxHours: BITCH_CONTINUOUS_DELETE_DURATION_MAX_HOURS,
    upgradeBaseCost: BITCH_DELETE_UPGRADE_BASE_COST,
    upgradeCostMultiplier: BITCH_DELETE_UPGRADE_COST_MULT,
  };
}

export async function getBitchStatus(
  accountId: string,
): Promise<BitchStatusResponse> {
  const installed = await isAppInstalled(accountId, "bitch");
  const clock = getGlobalClock();
  const { rows: moneyRows } = await query<{
    money: string;
    police_lock_until: Date | null;
  }>(
    `SELECT money::text, police_lock_until FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const money = Number(moneyRows[0]?.money ?? 0);
  const lockUntil = moneyRows[0]?.police_lock_until ?? null;
  const policeLocked = Boolean(lockUntil && lockUntil.getTime() > Date.now());

  if (!installed) {
    return {
      installed: false,
      money,
      scanEnabled: false,
      continuousDeleteEnabled: false,
      continuousDeleteOnAt: null,
      continuousDeleteEndsAt: null,
      continuousDeleteDurationHours: null,
      continuousDeletePrepaidCost: null,
      continuousDeleteSessionUpgradeLevel: null,
      deleteUpgradeLevel: 0,
      holders: { people: 0, companies: 0, nations: 0 },
      holderList: [],
      holderTotalQty: 0,
      history: [],
      constants: buildConstants(0, null),
      gameDayUtc: clock.gameDayUtc,
      policeLocked,
    };
  }

  const settings = await ensureSettings(pool, accountId);
  const holders = await countForeignHolders(accountId);
  const holderDetail = await listForeignHolders(accountId);
  await upsertDailySnapshot(accountId, clock.gameDayUtc, holders);
  const history = await listHistory(accountId);
  const upgradeLevel = settings.continuous_delete_upgrade_level ?? 0;
  const sessionLevel = settings.continuous_delete_enabled
    ? (settings.continuous_delete_session_upgrade_level ?? upgradeLevel)
    : null;

  return {
    installed: true,
    money,
    scanEnabled: settings.scan_enabled,
    continuousDeleteEnabled: settings.continuous_delete_enabled,
    continuousDeleteOnAt: settings.continuous_delete_on_at
      ? settings.continuous_delete_on_at.toISOString()
      : null,
    continuousDeleteEndsAt: settings.continuous_delete_ends_at
      ? settings.continuous_delete_ends_at.toISOString()
      : null,
    continuousDeleteDurationHours: settings.continuous_delete_duration_hours,
    continuousDeletePrepaidCost:
      settings.continuous_delete_prepaid_cost != null
        ? Number(settings.continuous_delete_prepaid_cost)
        : null,
    continuousDeleteSessionUpgradeLevel: sessionLevel,
    deleteUpgradeLevel: upgradeLevel,
    holders,
    holderList: holderDetail.holders,
    holderTotalQty: holderDetail.totalQty,
    history,
    constants: buildConstants(upgradeLevel, sessionLevel),
    gameDayUtc: clock.gameDayUtc,
    policeLocked,
  };
}

/** Authenticated holder list for the caller's own data only. */
export async function getBitchHolders(
  accountId: string,
): Promise<BitchHoldersResponse> {
  await requireBitchInstalled(accountId);
  return listForeignHolders(accountId);
}

export async function setBitchScanEnabled(
  accountId: string,
  enabled: boolean,
): Promise<BitchStatusResponse> {
  await requireBitchInstalled(accountId);
  await assertAccountNotPoliceLocked(accountId);
  await ensureSettings(pool, accountId);
  await query(
    `UPDATE bitch_settings
     SET scan_enabled = $2,
         updated_at = now()
     WHERE account_id = $1`,
    [accountId, enabled],
  );
  return getBitchStatus(accountId);
}

/**
 * Turn continuous delete on (prepaid for durationHours) or off (no refund).
 */
export async function setBitchContinuousDelete(
  accountId: string,
  enabled: boolean,
  durationHours?: number,
): Promise<BitchStatusResponse> {
  await requireBitchInstalled(accountId);
  await assertAccountNotPoliceLocked(accountId);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await ensureSettings(client, accountId);
    const { rows } = await client.query<SettingsRow>(
      `SELECT * FROM bitch_settings WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    const settings = rows[0]!;

    if (!enabled) {
      // Manual stop: prepaid time is spent (same as AI Agents). No refund.
      // Hours already completed still get their round before the state clears.
      await runDueDeleteRounds(client, settings, new Date());
      await client.query(
        `UPDATE bitch_settings
         SET ${clearContinuousDeleteSql()},
             updated_at = now()
         WHERE account_id = $1`,
        [accountId],
      );
      await client.query("COMMIT");
      return getBitchStatus(accountId);
    }

    if (settings.continuous_delete_enabled) {
      await client.query("COMMIT");
      return getBitchStatus(accountId);
    }

    const hours = Math.floor(Number(durationHours));
    if (
      !Number.isFinite(hours) ||
      hours < BITCH_CONTINUOUS_DELETE_DURATION_MIN_HOURS ||
      hours > BITCH_CONTINUOUS_DELETE_DURATION_MAX_HOURS
    ) {
      throw Object.assign(
        new Error(
          `Choose a duration from ${BITCH_CONTINUOUS_DELETE_DURATION_MIN_HOURS} to ${BITCH_CONTINUOUS_DELETE_DURATION_MAX_HOURS} hours`,
        ),
        { statusCode: 400, code: "INVALID_DURATION" },
      );
    }

    const upgradeLevel = settings.continuous_delete_upgrade_level ?? 0;
    const { purchasePrice } = await import("@h4ck/shared");
    const { syndicateDiscountFor } = await import("./syndicateUpgrades.js");
    const scrubSyn = await syndicateDiscountFor(
      accountId,
      "scrub_discount",
      client,
    );
    const prepaidBase = bitchContinuousDeletePrepaidCost(hours, upgradeLevel);
    const prepaid = purchasePrice(prepaidBase, false, scrubSyn);
    await applyMoneyDelta(
      client,
      accountId,
      -prepaid,
      "bitch_continuous_delete",
      `B.I.T.C.H. continuous delete: prepaid ${hours}h`,
    );

    const now = new Date();
    const endsAt = new Date(now.getTime() + hours * HOUR_MS);
    await client.query(
      `UPDATE bitch_settings
       SET continuous_delete_enabled = TRUE,
           continuous_delete_on_at = $2,
           continuous_delete_ends_at = $3,
           continuous_delete_duration_hours = $4,
           continuous_delete_prepaid_cost = $5,
           continuous_delete_session_upgrade_level = $6,
           last_billed_at = $2,
           last_delete_tick_at = $2,
           updated_at = now()
       WHERE account_id = $1`,
      [accountId, now, endsAt, hours, prepaid, upgradeLevel],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  return getBitchStatus(accountId);
}

/**
 * Permanent continuous-delete upgrade. Mid-session purchases raise the account
 * level now; the active session keeps its snapshotted delete range and prepaid
 * rate until it ends.
 */
export async function upgradeBitchContinuousDelete(
  accountId: string,
): Promise<BitchStatusResponse> {
  await requireBitchInstalled(accountId);
  await assertAccountNotPoliceLocked(accountId);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await ensureSettings(client, accountId);
    const { rows } = await client.query<SettingsRow>(
      `SELECT * FROM bitch_settings WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    const settings = rows[0]!;
    const current = settings.continuous_delete_upgrade_level ?? 0;
    const cost = bitchDeleteNextUpgradeCost(current);
    if (cost == null) {
      throw Object.assign(
        new Error("No further continuous delete upgrades available"),
        { statusCode: 409, code: "UPGRADE_CAP" },
      );
    }

    await applyMoneyDelta(
      client,
      accountId,
      -cost,
      "bitch_continuous_delete_upgrade",
      `B.I.T.C.H. continuous delete upgrade to level ${current + 1}`,
    );
    await client.query(
      `UPDATE bitch_settings
       SET continuous_delete_upgrade_level = continuous_delete_upgrade_level + 1,
           updated_at = now()
       WHERE account_id = $1`,
      [accountId],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  return getBitchStatus(accountId);
}

/**
 * Runs one deletion round for every completed paid hour that has not had one.
 * Hours are counted from the session start, so a late worker tick neither
 * delays the following hours nor loses one, and the hour ending at expiry
 * still counts. The caller must hold the settings row FOR UPDATE.
 */
async function runDueDeleteRounds(
  client: PoolClient,
  row: SettingsRow,
  now: Date,
): Promise<number> {
  if (!row.continuous_delete_enabled || !row.continuous_delete_on_at) return 0;
  const onAt = row.continuous_delete_on_at.getTime();
  const endsAt = row.continuous_delete_ends_at?.getTime() ?? Infinity;
  const paidUntil = Math.min(now.getTime(), endsAt);
  const dueHours = Math.floor((paidUntil - onAt) / HOUR_MS);
  const lastRound = row.last_delete_tick_at?.getTime() ?? onAt;
  const doneHours = Math.max(0, Math.floor((lastRound - onAt) / HOUR_MS));
  if (dueHours <= doneHours) return 0;

  const sessionLevel =
    row.continuous_delete_session_upgrade_level ??
    row.continuous_delete_upgrade_level ??
    0;
  const range = bitchDeletePerHourRange(sessionLevel);

  let deleted = 0;
  for (let hour = doneHours; hour < dueHours; hour++) {
    const want = randomDeleteCount(range.min, range.max);
    if (want === 0) continue;
    deleted += await removeForeignData(client, row.account_id, want);
  }

  await client.query(
    `UPDATE bitch_settings
     SET last_delete_tick_at = $2,
         updated_at = now()
     WHERE account_id = $1`,
    [row.account_id, new Date(onAt + dueHours * HOUR_MS)],
  );
  return deleted;
}

async function maybeDigest(
  accountId: string,
  settings: SettingsRow,
  people: number,
  now: Date,
): Promise<void> {
  if (!settings.scan_enabled) return;
  if (people <= settings.last_digest_people) {
    // Still refresh digest watermark hourly so we don't spam after drops
    if (
      settings.last_digest_at &&
      now.getTime() - settings.last_digest_at.getTime() < HOUR_MS
    ) {
      return;
    }
    await query(
      `UPDATE bitch_settings
       SET last_digest_people = $2,
           last_digest_at = $3,
           updated_at = now()
       WHERE account_id = $1`,
      [accountId, people, now],
    );
    return;
  }

  const due =
    !settings.last_digest_at ||
    now.getTime() - settings.last_digest_at.getTime() >= HOUR_MS;
  if (!due) return;

  const gained = people - settings.last_digest_people;
  await createNotification(accountId, {
    kind: "system",
    title: "B.I.T.C.H. scan update",
    body:
      gained === 1
        ? `1 new person holds a copy of your data (${people} people total).`
        : `${gained} new people hold copies of your data (${people} people total).`,
    href: { app: "bitch" },
    meta: { people, gained },
  });
  await query(
    `UPDATE bitch_settings
     SET last_digest_people = $2,
         last_digest_at = $3,
         updated_at = now()
     WHERE account_id = $1`,
    [accountId, people, now],
  );
}

async function tickOneAccount(
  accountId: string,
  settings: SettingsRow,
  now: Date,
  dayUtc: string,
): Promise<{ deleted: number; expired: boolean }> {
  let deleted = 0;
  let expired = false;
  const holders = await countForeignHolders(accountId);
  await upsertDailySnapshot(accountId, dayUtc, holders);
  await maybeDigest(accountId, settings, holders.people, now);

  if (!settings.continuous_delete_enabled || !settings.continuous_delete_on_at) {
    return { deleted, expired };
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: locked } = await client.query<SettingsRow>(
      `SELECT * FROM bitch_settings WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    const row = locked[0];
    if (!row?.continuous_delete_enabled || !row.continuous_delete_on_at) {
      await client.query("COMMIT");
      return { deleted, expired };
    }

    // Before the expiry check: the last paid hour ends exactly at expiry.
    deleted = await runDueDeleteRounds(client, row, now);

    const endsAt = row.continuous_delete_ends_at?.getTime() ?? null;
    if (endsAt != null && now.getTime() >= endsAt) {
      await client.query(
        `UPDATE bitch_settings
         SET ${clearContinuousDeleteSql()},
             updated_at = now()
         WHERE account_id = $1`,
        [accountId],
      );
      await client.query("COMMIT");
      await createNotification(accountId, {
        kind: "system",
        title: "B.I.T.C.H. continuous delete off",
        body: "Your prepaid continuous delete time ended.",
        href: { app: "bitch" },
      });
      return { deleted, expired: true };
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  return { deleted, expired };
}

/**
 * Periodic tick: snapshots + hourly digests + continuous delete wipes / expiry.
 */
export async function tickBitch(): Promise<{
  accounts: number;
  deleted: number;
  expired: number;
}> {
  const clock = getGlobalClock();
  const now = new Date(clock.epochMs);
  const { rows } = await query<SettingsRow>(
    `SELECT * FROM bitch_settings
     WHERE scan_enabled = TRUE
        OR continuous_delete_enabled = TRUE`,
  );
  let deleted = 0;
  let expired = 0;
  for (const row of rows) {
    try {
      const result = await tickOneAccount(
        row.account_id,
        row,
        now,
        clock.gameDayUtc,
      );
      deleted += result.deleted;
      if (result.expired) expired += 1;
    } catch {
      // Keep ticking other accounts
    }
  }
  return { accounts: rows.length, deleted, expired };
}

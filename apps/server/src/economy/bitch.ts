/**
 * B.I.T.C.H. — Ban Invasive Trackers & Clear History.
 * Store unlock; continuous scan; continuous delete (fee); change-all invalidate.
 * Alpha: people holders only (companies/nations stay 0 until beta).
 */
import {
  BITCH_CHANGE_ALL_COST,
  BITCH_CONTINUOUS_DELETE_FEE,
  BITCH_DELETE_PER_HOUR_MAX,
  BITCH_DELETE_PER_HOUR_MIN,
  BITCH_PRICE,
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
const DAY_MS = 24 * HOUR_MS;

interface SettingsRow {
  account_id: string;
  scan_enabled: boolean;
  continuous_delete_enabled: boolean;
  continuous_delete_on_at: Date | null;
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
 * Delete foreign copies of `subjectAccountId`'s data owned by others.
 * Includes backup-flagged packets. Never touches the subject's own inventory
 * of others' data.
 */
async function deleteForeignCopies(
  client: PoolClient,
  subjectAccountId: string,
  packetIds: string[],
): Promise<number> {
  if (packetIds.length === 0) return 0;
  const { rows } = await client.query<{
    id: string;
    owner_account_id: string;
  }>(
    `DELETE FROM data_packets
     WHERE id = ANY($1::uuid[])
       AND subject_kind = 'player'
       AND subject_id = $2
       AND owner_account_id <> $2::uuid
     RETURNING id, owner_account_id`,
    [packetIds, subjectAccountId],
  );
  const owners = new Set(rows.map((r) => r.owner_account_id));
  for (const ownerId of owners) {
    await refreshOwnerMemory(client, ownerId);
  }
  return rows.length;
}

function randomDeleteCount(): number {
  const span = BITCH_DELETE_PER_HOUR_MAX - BITCH_DELETE_PER_HOUR_MIN + 1;
  return (
    BITCH_DELETE_PER_HOUR_MIN + Math.floor(Math.random() * span)
  );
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

  const constants = {
    unlockPrice: BITCH_PRICE,
    continuousDeleteFee: BITCH_CONTINUOUS_DELETE_FEE,
    changeAllCost: BITCH_CHANGE_ALL_COST,
    deletePerHourMin: BITCH_DELETE_PER_HOUR_MIN,
    deletePerHourMax: BITCH_DELETE_PER_HOUR_MAX,
  };

  if (!installed) {
    return {
      installed: false,
      money,
      scanEnabled: false,
      continuousDeleteEnabled: false,
      continuousDeleteOnAt: null,
      lastBilledAt: null,
      holders: { people: 0, companies: 0, nations: 0 },
      holderList: [],
      holderTotalQty: 0,
      history: [],
      constants,
      gameDayUtc: clock.gameDayUtc,
      policeLocked,
    };
  }

  const settings = await ensureSettings(pool, accountId);
  const holders = await countForeignHolders(accountId);
  const holderDetail = await listForeignHolders(accountId);
  await upsertDailySnapshot(accountId, clock.gameDayUtc, holders);
  const history = await listHistory(accountId);

  return {
    installed: true,
    money,
    scanEnabled: settings.scan_enabled,
    continuousDeleteEnabled: settings.continuous_delete_enabled,
    continuousDeleteOnAt: settings.continuous_delete_on_at
      ? settings.continuous_delete_on_at.toISOString()
      : null,
    lastBilledAt: settings.last_billed_at
      ? settings.last_billed_at.toISOString()
      : null,
    holders,
    holderList: holderDetail.holders,
    holderTotalQty: holderDetail.totalQty,
    history,
    constants,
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

export async function setBitchContinuousDelete(
  accountId: string,
  enabled: boolean,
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
      await client.query(
        `UPDATE bitch_settings
         SET continuous_delete_enabled = FALSE,
             continuous_delete_on_at = NULL,
             last_billed_at = NULL,
             last_delete_tick_at = NULL,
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

    // Charge first fee on ON
    await applyMoneyDelta(
      client,
      accountId,
      -BITCH_CONTINUOUS_DELETE_FEE,
      "bitch_continuous_delete",
      "B.I.T.C.H. continuous delete: started",
    );
    const now = new Date();
    await client.query(
      `UPDATE bitch_settings
       SET continuous_delete_enabled = TRUE,
           continuous_delete_on_at = $2,
           last_billed_at = $2,
           last_delete_tick_at = $2,
           updated_at = now()
       WHERE account_id = $1`,
      [accountId, now],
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
 * One-shot invalidate: foreign copies of your data become unusable for
 * Scam/sale (including backed-up). Your inventory of others' data is untouched.
 */
export async function bitchChangeAll(
  accountId: string,
): Promise<{ invalidated: number; balanceAfter: number; status: BitchStatusResponse }> {
  await requireBitchInstalled(accountId);
  await assertAccountNotPoliceLocked(accountId);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const paid = await applyMoneyDelta(
      client,
      accountId,
      -BITCH_CHANGE_ALL_COST,
      "bitch_change_all",
      "B.I.T.C.H. change-all: invalidate foreign copies",
    );
    const { rows } = await client.query<{ id: string }>(
      `UPDATE data_packets
       SET usable_for_scam_sale = FALSE
       WHERE subject_kind = 'player'
         AND subject_id = $1
         AND owner_account_id <> $1::uuid
         AND usable_for_scam_sale = TRUE
       RETURNING id`,
      [accountId],
    );
    await client.query("COMMIT");
    const status = await getBitchStatus(accountId);
    return {
      invalidated: rows.length,
      balanceAfter: paid.balanceAfter,
      status,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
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
): Promise<{ deleted: number; billed: boolean }> {
  let deleted = 0;
  let billed = false;
  const holders = await countForeignHolders(accountId);
  await upsertDailySnapshot(accountId, dayUtc, holders);
  await maybeDigest(accountId, settings, holders.people, now);

  if (!settings.continuous_delete_enabled || !settings.continuous_delete_on_at) {
    return { deleted, billed };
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
      return { deleted, billed };
    }

    // Bill every 24h from ON timestamp
    const onAt = row.continuous_delete_on_at.getTime();
    const lastBilled = row.last_billed_at?.getTime() ?? onAt;
    const periodsDue = Math.floor((now.getTime() - onAt) / DAY_MS);
    const periodsBilled = Math.floor((lastBilled - onAt) / DAY_MS);
    if (periodsDue > periodsBilled) {
      const fees = periodsDue - periodsBilled;
      for (let i = 0; i < fees; i += 1) {
        try {
          await applyMoneyDelta(
            client,
            accountId,
            -BITCH_CONTINUOUS_DELETE_FEE,
            "bitch_continuous_delete",
            "B.I.T.C.H. continuous delete: daily fee",
          );
          billed = true;
        } catch (err) {
          // Insufficient funds → turn OFF
          await client.query(
            `UPDATE bitch_settings
             SET continuous_delete_enabled = FALSE,
                 continuous_delete_on_at = NULL,
                 last_billed_at = NULL,
                 last_delete_tick_at = NULL,
                 updated_at = now()
             WHERE account_id = $1`,
            [accountId],
          );
          await client.query("COMMIT");
          await createNotification(accountId, {
            kind: "system",
            title: "B.I.T.C.H. continuous delete off",
            body: "Not enough money for the daily fee. Continuous delete stopped.",
            href: { app: "bitch" },
          });
          return { deleted, billed };
        }
      }
      await client.query(
        `UPDATE bitch_settings
         SET last_billed_at = $2,
             updated_at = now()
         WHERE account_id = $1`,
        [accountId, new Date(onAt + periodsDue * DAY_MS)],
      );
    }

    const lastTick = row.last_delete_tick_at?.getTime() ?? onAt;
    if (now.getTime() - lastTick >= HOUR_MS) {
      const want = randomDeleteCount();
      const { rows: candidates } = await client.query<{ id: string }>(
        `SELECT id FROM data_packets
         WHERE subject_kind = 'player'
           AND subject_id = $1
           AND owner_account_id <> $1::uuid
         ORDER BY random()
         LIMIT $2
         FOR UPDATE SKIP LOCKED`,
        [accountId, want],
      );
      deleted = await deleteForeignCopies(
        client,
        accountId,
        candidates.map((c) => c.id),
      );
      await client.query(
        `UPDATE bitch_settings
         SET last_delete_tick_at = $2,
             updated_at = now()
         WHERE account_id = $1`,
        [accountId, now],
      );
    }

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  return { deleted, billed };
}

/**
 * Periodic tick: snapshots + hourly digests + continuous delete billing/wipes.
 */
export async function tickBitch(): Promise<{
  accounts: number;
  deleted: number;
  billed: number;
}> {
  const clock = getGlobalClock();
  const now = new Date(clock.epochMs);
  const { rows } = await query<SettingsRow>(
    `SELECT * FROM bitch_settings
     WHERE scan_enabled = TRUE
        OR continuous_delete_enabled = TRUE`,
  );
  let deleted = 0;
  let billed = 0;
  for (const row of rows) {
    try {
      const result = await tickOneAccount(
        row.account_id,
        row,
        now,
        clock.gameDayUtc,
      );
      deleted += result.deleted;
      if (result.billed) billed += 1;
    } catch {
      // Keep ticking other accounts
    }
  }
  return { accounts: rows.length, deleted, billed };
}

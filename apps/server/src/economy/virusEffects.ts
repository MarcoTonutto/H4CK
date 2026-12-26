/**
 * Active virus infections: hack modifiers, steal loot cut, daily siphons.
 * Victim is never notified.
 */
import {
  applyVirusStealLootQty,
  rollStealPacketQty,
  virusHackModsFromCounts,
  virusMoneyStealAmount,
  type VirusHackMods,
  type VirusTypeId,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { getGlobalClock } from "../clock.js";
import { pool, query } from "../db/pool.js";
import {
  isNewbieProtected,
  markNewbieShieldEnded,
} from "../h4ck/newbie.js";
import { applyMoneyDelta } from "./ledger.js";

export async function loadPlayerShieldRow(
  accountId: string,
  client?: PoolClient,
): Promise<{
  memory_used: number;
  power_level: number;
  newbie_shield_ended: boolean;
  created_at: Date;
} | null> {
  const runner = client ?? pool;
  const { rows } = await runner.query<{
    memory_used: number;
    power_level: number;
    newbie_shield_ended: boolean;
    created_at: Date;
  }>(
    `SELECT ps.memory_used, ps.power_level, ps.newbie_shield_ended, a.created_at
     FROM player_state ps
     JOIN accounts a ON a.id = ps.account_id
     WHERE ps.account_id = $1`,
    [accountId],
  );
  return rows[0] ?? null;
}

/** Newbie shield blocks virus infection. */
export async function isNewbieShieldBlockingViruses(
  accountId: string,
  client?: PoolClient,
): Promise<boolean> {
  const row = await loadPlayerShieldRow(accountId, client);
  if (!row) return false;
  const shield = isNewbieProtected({
    totalData: row.memory_used,
    accountCreatedAt: row.created_at,
    powerLevel: row.power_level,
    shieldEnded: row.newbie_shield_ended,
  });
  if (shield.shouldMarkEnded) {
    await markNewbieShieldEnded(accountId);
    return false;
  }
  return shield.protected;
}

/** Slow Hack and Dull Hack on the player who launches the hack. */
export async function loadVirusHackMods(
  attackerAccountId: string,
  client?: PoolClient,
): Promise<VirusHackMods> {
  const runner = client ?? pool;
  const { rows } = await runner.query<{ virus_type: VirusTypeId; n: string }>(
    `SELECT virus_type, COUNT(*)::text AS n
     FROM virus_infections
     WHERE victim_account_id = $1
       AND active = TRUE
       AND virus_type IN ('slow_hack', 'dull_hack')
     GROUP BY virus_type`,
    [attackerAccountId],
  );
  let slowHack = 0;
  let dullHack = 0;
  for (const row of rows) {
    if (row.virus_type === "slow_hack") slowHack = Number(row.n);
    if (row.virus_type === "dull_hack") dullHack = Number(row.n);
  }
  return virusHackModsFromCounts({ slowHack, dullHack });
}

export async function countThinLootInfections(
  accountId: string,
  client?: PoolClient,
): Promise<number> {
  const runner = client ?? pool;
  const { rows } = await runner.query<{ n: string }>(
    `SELECT COUNT(*)::text AS n
     FROM virus_infections
     WHERE victim_account_id = $1
       AND active = TRUE
       AND virus_type = 'thin_loot'`,
    [accountId],
  );
  return Number(rows[0]?.n ?? 0);
}

export async function applyThinLootToStealQty(
  attackerAccountId: string,
  qty: number,
  client?: PoolClient,
): Promise<number> {
  const n = await countThinLootInfections(attackerAccountId, client);
  return applyVirusStealLootQty(qty, n);
}

export async function tryInfectFromCamouflagedVirus(
  client: PoolClient,
  opts: {
    virusId: string | null;
    creatorAccountId: string;
    infectorAccountId: string;
    victimAccountId: string;
    virusType: VirusTypeId;
  },
): Promise<"infected" | "blocked" | "duplicate"> {
  if (opts.creatorAccountId === opts.victimAccountId) return "blocked";
  if (await isNewbieShieldBlockingViruses(opts.victimAccountId, client)) {
    return "blocked";
  }
  try {
    await client.query(
      `INSERT INTO virus_infections (
         virus_id, creator_account_id, infector_account_id,
         victim_account_id, virus_type
       ) VALUES ($1, $2, $3, $4, $5)`,
      [
        opts.virusId,
        opts.creatorAccountId,
        opts.infectorAccountId,
        opts.victimAccountId,
        opts.virusType,
      ],
    );
    return "infected";
  } catch (err) {
    const code =
      err && typeof err === "object" && "code" in err
        ? String((err as { code: string }).code)
        : "";
    if (code === "23505") return "duplicate";
    throw err;
  }
}

/** Copy data about the infected player, like H4CK steal. Victim packets stay. */
async function copySiphonData(
  client: PoolClient,
  victimId: string,
  infectorId: string,
): Promise<number> {
  const { rows: infectorRows } = await client.query<{
    memory_cap: number;
    memory_used: number;
    loot_level: number;
  }>(
    `SELECT memory_cap, memory_used, loot_level FROM player_state
     WHERE account_id = $1 FOR UPDATE`,
    [infectorId],
  );
  const free = Math.max(
    0,
    (infectorRows[0]?.memory_cap ?? 0) - (infectorRows[0]?.memory_used ?? 0),
  );
  if (free < 1) return 0;
  const rolled = rollStealPacketQty(Number(infectorRows[0]?.loot_level ?? 0));
  const desired = await applyThinLootToStealQty(infectorId, rolled, client);
  const qty = Math.min(desired, free);
  if (qty < 1) return 0;
  const { rows: nickRows } = await client.query<{ nick: string | null }>(
    `SELECT nick FROM userfaces_profiles WHERE account_id = $1`,
    [victimId],
  );
  await client.query(
    `INSERT INTO data_packets (
       owner_account_id, subject_kind, subject_id, subject_label,
       qty, source, usable_for_scam_sale, still_occupies_memory
     ) VALUES ($1, 'player', $2, $3, $4, 'virus', TRUE, TRUE)`,
    [infectorId, victimId, nickRows[0]?.nick ?? "Unknown", qty],
  );
  await client.query(
    `UPDATE player_state
     SET memory_used = memory_used + $2, updated_at = now()
     WHERE account_id = $1`,
    [infectorId, qty],
  );
  return qty;
}

/** Midnight: cash siphon 5% and data siphon copy like steal, silent for the victim. */
export async function runMidnightVirusSiphons(): Promise<{
  settledDay: string | null;
  processed: number;
}> {
  const clock = getGlobalClock();
  const day = clock.gameDayUtc;
  const client = await pool.connect();
  let processed = 0;
  try {
    await client.query("BEGIN");
    const { rows: watermark } = await client.query<{ value: string }>(
      `SELECT value FROM world_state WHERE key = 'virus_siphon_game_day' FOR UPDATE`,
    );
    if (watermark[0]?.value === day) {
      await client.query("COMMIT");
      return { settledDay: null, processed: 0 };
    }

    const { rows: infections } = await client.query<{
      id: string;
      creator_account_id: string;
      infector_account_id: string | null;
      victim_account_id: string;
      virus_type: VirusTypeId;
    }>(
      `SELECT id, creator_account_id, infector_account_id,
              victim_account_id, virus_type
       FROM virus_infections
       WHERE active = TRUE
         AND virus_type IN ('cash_siphon', 'data_siphon')
         AND (last_daily_game_day IS NULL OR last_daily_game_day < $1::date)
       ORDER BY infected_at ASC
       FOR UPDATE`,
      [day],
    );

    for (const inf of infections) {
      // Migration 099 filled missing infector_account_id with the creator.
      const beneficiaryId = inf.infector_account_id ?? inf.creator_account_id;
      const { rows: beneficiaryAlive } = await client.query<{
        anonymized_at: Date | null;
      }>(`SELECT anonymized_at FROM accounts WHERE id = $1`, [beneficiaryId]);
      if (!beneficiaryAlive[0] || beneficiaryAlive[0].anonymized_at) {
        await client.query(
          `UPDATE virus_infections
           SET last_daily_game_day = $2::date
           WHERE id = $1`,
          [inf.id, day],
        );
        continue;
      }

      if (inf.virus_type === "cash_siphon") {
        const { rows: moneyRows } = await client.query<{ money: string }>(
          `SELECT money::text FROM player_state WHERE account_id = $1 FOR UPDATE`,
          [inf.victim_account_id],
        );
        const take = virusMoneyStealAmount(Number(moneyRows[0]?.money ?? 0));
        if (take > 0) {
          await applyMoneyDelta(
            client,
            inf.victim_account_id,
            -take,
            "balance_change",
            "Balance change",
            { silent: true },
          );
          await applyMoneyDelta(
            client,
            beneficiaryId,
            take,
            "virus_loot",
            "Virus proceeds",
            { silent: true },
          );
        }
      } else {
        await copySiphonData(client, inf.victim_account_id, beneficiaryId);
      }

      await client.query(
        `UPDATE virus_infections
         SET last_daily_game_day = $2::date
         WHERE id = $1`,
        [inf.id, day],
      );
      processed += 1;
    }

    await client.query(
      `INSERT INTO world_state (key, value, updated_at)
       VALUES ('virus_siphon_game_day', $1, now())
       ON CONFLICT (key) DO UPDATE
         SET value = EXCLUDED.value, updated_at = now()`,
      [day],
    );
    await client.query("COMMIT");
    return { settledDay: day, processed };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function countActiveInfections(
  accountId: string,
): Promise<number> {
  const { rows } = await query<{ n: string }>(
    `SELECT COUNT(*)::text AS n
     FROM virus_infections
     WHERE victim_account_id = $1 AND active = TRUE`,
    [accountId],
  );
  return Number(rows[0]?.n ?? 0);
}

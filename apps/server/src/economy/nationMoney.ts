/**
 * Nation available-money daily recharge from seated company production.
 * Yield = floor(23% × Σ daily production); NOT deducted from companies.
 * Idempotent via world_state watermark (safe under multi-instance tick).
 */
import {
  NPC_COMPANY_BY_NATION,
  WORLD_NATION_LIST,
  isIndustrySectorId,
  isWorldNationId,
  nationDailyRechargeFromCompanyProd,
  blockServicesIncomeMultiplier,
  sabotageIncomeMultiplier,
  seatDailyGrossIncome,
  stateWorldTargetId,
  type WorldNationId,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { getGlobalClock } from "../clock.js";
import { pool } from "../db/pool.js";
import { listActiveTemporaryEffects } from "../h4ck/temporaryEffects.js";
import { addGameDays } from "./salary.js";
import { getLiveNationMod } from "./nationPrefs.js";

const WATERMARK_KEY = "nation_money_last_settled_game_day";

async function npcCompanyDailyProd(
  client: PoolClient,
  companyId: string,
  nationId: WorldNationId,
): Promise<number> {
  const { rows } = await client.query<{ sec_rating: number }>(
    `SELECT sec_rating FROM world_targets WHERE id = $1 AND kind = 'company'`,
    [companyId],
  );
  const sec = Number(rows[0]?.sec_rating ?? 0);
  const prod = Math.max(0, Math.floor(sec) - 100);
  const gross = seatDailyGrossIncome(prod, 1);
  const sabotageEffects = (
    await listActiveTemporaryEffects("company", companyId, client)
  ).filter((e) => e.effectType === "sabotage");
  const blockEffects = (
    await listActiveTemporaryEffects(
      "state",
      stateWorldTargetId(nationId),
      client,
    )
  ).filter((e) => e.effectType === "block_services");
  const mult =
    sabotageIncomeMultiplier(sabotageEffects) *
    blockServicesIncomeMultiplier(blockEffects);
  return Math.floor(gross * mult);
}

/**
 * Sum daily production of companies seated in `nationId`:
 * - seeded NPC company for that nation (1:1)
 * - each player-company seat in that nation (seat gross income)
 */
export async function sumNationCompanyDailyProduction(
  client: PoolClient,
  nationId: WorldNationId,
): Promise<number> {
  let sum = 0;

  const npcCompanyId = NPC_COMPANY_BY_NATION[nationId];
  if (npcCompanyId) {
    sum += await npcCompanyDailyProd(client, npcCompanyId, nationId);
  }

  const { rows: seats } = await client.query<{
    company_id: string;
    is_hq: boolean;
    sector_id: string;
  }>(
    `SELECT s.company_id, s.is_hq, c.sector_id
     FROM company_seats s
     JOIN player_companies c ON c.id = s.company_id
     WHERE s.nation_id = $1`,
    [nationId],
  );

  const nationBlockEffects = (
    await listActiveTemporaryEffects(
      "state",
      stateWorldTargetId(nationId),
      client,
    )
  ).filter((e) => e.effectType === "block_services");
  const nationBlockMult = blockServicesIncomeMultiplier(nationBlockEffects);

  for (const seat of seats) {
    if (!isIndustrySectorId(seat.sector_id)) continue;
    const { rows: prodRows } = await client.query<{ sum: string }>(
      `SELECT COALESCE(SUM(productivity), 0)::text AS sum
       FROM company_employees WHERE company_id = $1`,
      [seat.company_id],
    );
    const sumProd = Math.max(0, Math.floor(Number(prodRows[0]?.sum ?? 0)));
    if (sumProd <= 0) continue;
    const nationMod = await getLiveNationMod(
      nationId,
      seat.sector_id,
      seat.is_hq,
      client,
    );
    sum += Math.floor(
      seatDailyGrossIncome(sumProd, nationMod) * nationBlockMult,
    );
  }

  return sum;
}

async function settleNationMoneyDay(
  client: PoolClient,
): Promise<{ nations: number; totalAdded: number }> {
  let nations = 0;
  let totalAdded = 0;

  for (const nation of WORLD_NATION_LIST) {
    const nationId = nation.id;
    if (!isWorldNationId(nationId)) continue;
    const prodSum = await sumNationCompanyDailyProduction(client, nationId);
    const add = nationDailyRechargeFromCompanyProd(prodSum);
    if (add <= 0) continue;
    const targetId = stateWorldTargetId(nationId);
    const { rowCount } = await client.query(
      `UPDATE world_targets
       SET money = money + $2
       WHERE id = $1 AND kind = 'state'`,
      [targetId, add],
    );
    if ((rowCount ?? 0) > 0) {
      nations += 1;
      totalAdded += add;
    }
  }

  return { nations, totalAdded };
}

/**
 * Midnight nation money recharge. Idempotent per game day via world_state.
 */
export async function runMidnightNationMoneyRecharge(
  now: Date = new Date(),
): Promise<{
  settledDay: string | null;
  nations: number;
  totalAdded: number;
}> {
  const clock = getGlobalClock(now);
  const endedDay = addGameDays(clock.gameDayUtc, -1);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: wm } = await client.query<{ value: string }>(
      `SELECT value FROM world_state WHERE key = $1 FOR UPDATE`,
      [WATERMARK_KEY],
    );
    const lastSettled = wm[0]?.value ?? null;
    if (lastSettled && lastSettled >= endedDay) {
      await client.query("COMMIT");
      return { settledDay: null, nations: 0, totalAdded: 0 };
    }

    let nations = 0;
    let totalAdded = 0;
    let cursor = lastSettled ? addGameDays(lastSettled, 1) : endedDay;
    while (cursor <= endedDay) {
      const day = await settleNationMoneyDay(client);
      nations += day.nations;
      totalAdded += day.totalAdded;
      cursor = addGameDays(cursor, 1);
    }

    await client.query(
      `INSERT INTO world_state (key, value, updated_at)
       VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE
         SET value = EXCLUDED.value, updated_at = now()`,
      [WATERMARK_KEY, endedDay],
    );
    await client.query("COMMIT");
    return { settledDay: endedDay, nations, totalAdded };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

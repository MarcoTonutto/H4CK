/**
 * Keep seeded NPC / NPC-company `world_targets.money` synced to Sec formula.
 * Idempotent via world_state watermark (daily).
 */
import {
  worldCompanyAvailableMoney,
  worldNpcTargetAvailableMoney,
} from "@h4ck/shared";
import { getGlobalClock } from "../clock.js";
import { pool } from "../db/pool.js";
import { addGameDays } from "./salary.js";

const WATERMARK_KEY = "world_npc_company_money_last_synced_game_day";

export async function syncWorldNpcCompanyMoney(
  now: Date = new Date(),
): Promise<{
  settledDay: string | null;
  npcs: number;
  companies: number;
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
    const last = wm[0]?.value ?? null;
    if (last && last >= endedDay) {
      await client.query("COMMIT");
      return { settledDay: null, npcs: 0, companies: 0 };
    }

    const { rows } = await client.query<{
      id: string;
      kind: "npc" | "company";
      sec_rating: number;
    }>(
      `SELECT id, kind, sec_rating
       FROM world_targets
       WHERE kind IN ('npc', 'company')
       FOR UPDATE`,
    );

    let npcs = 0;
    let companies = 0;
    for (const row of rows) {
      const money =
        row.kind === "npc"
          ? worldNpcTargetAvailableMoney(row.id, row.sec_rating)
          : worldCompanyAvailableMoney(row.sec_rating);
      await client.query(`UPDATE world_targets SET money = $2 WHERE id = $1`, [
        row.id,
        money,
      ]);
      if (row.kind === "npc") npcs += 1;
      else companies += 1;
    }

    await client.query(
      `INSERT INTO world_state (key, value, updated_at)
       VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE
         SET value = EXCLUDED.value, updated_at = now()`,
      [WATERMARK_KEY, endedDay],
    );
    await client.query("COMMIT");
    return { settledDay: endedDay, npcs, companies };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

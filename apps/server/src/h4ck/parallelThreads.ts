/** Buy H4CK Parallel Threads upgrades (manual concurrent hack slots). */
import {
  parallelThreadsManualSlotCap,
  parallelThreadsNextCost,
  purchasePrice,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { applyMoneyDelta } from "../economy/ledger.js";
import { moneyLessThan } from "../economy/moneySafe.js";
import { syndicateDiscountFor } from "../economy/syndicateUpgrades.js";
import { lockPlayer, requireH4ckInstalled } from "./guards.js";

export async function buyParallelThreads(accountId: string): Promise<{
  ok: true;
  paid: number;
  balanceAfter: number;
  parallelThreadsLevel: number;
  manualHackSlotCap: number;
  nextParallelThreadsCost: number | null;
}> {
  await requireH4ckInstalled(accountId);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const player = await lockPlayer(client, accountId);
    const currentLevel = player.parallel_threads_level ?? 0;
    const listCost = parallelThreadsNextCost(currentLevel);
    if (listCost == null) {
      throw Object.assign(
        new Error(
          "Parallel Threads is at the technical money limit for this build",
        ),
        { statusCode: 400, code: "PARALLEL_THREADS_CAP" },
      );
    }
    const accountant = player.active_job_id === "accountant";
    const threadSyn = await syndicateDiscountFor(
      accountId,
      "thread_pool",
      client,
    );
    const cost = purchasePrice(listCost, accountant, threadSyn);
    if (moneyLessThan(player.money, cost)) {
      throw Object.assign(new Error("Not enough money"), {
        statusCode: 400,
        code: "INSUFFICIENT_FUNDS",
      });
    }
    const { balanceAfter } = await applyMoneyDelta(
      client,
      accountId,
      -cost,
      "parallel_threads_buy",
      `Parallel Threads upgrade #${currentLevel + 1}`,
    );
    const { rows } = await client.query<{ parallel_threads_level: number }>(
      `UPDATE player_state
       SET parallel_threads_level = parallel_threads_level + 1,
           updated_at = now()
       WHERE account_id = $1
       RETURNING parallel_threads_level`,
      [accountId],
    );
    const level = rows[0]!.parallel_threads_level;
    await client.query("COMMIT");
    return {
      ok: true,
      paid: cost,
      balanceAfter,
      parallelThreadsLevel: level,
      manualHackSlotCap: parallelThreadsManualSlotCap(level),
      nextParallelThreadsCost: parallelThreadsNextCost(level),
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

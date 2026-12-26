/** Memory-full gate used before AI Agents activation flows. */
import { pool } from "../db/pool.js";
import {
  assertMemoryNotFull,
  lockMemoryRow,
} from "../economy/memory.js";

/**
 * Memory-full gate for AI Agents. Prefer /api/ai-agents activate/buy.
 */
export async function attemptStartAi(
  accountId: string,
  _agentId?: string,
): Promise<{ ok: true; deferred: true; message: string }> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const mem = await lockMemoryRow(client, accountId);
    assertMemoryNotFull(mem, "startAi");
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  return {
    ok: true,
    deferred: true,
    message:
      "Disk has free space. Open DataCrawlers from Store to buy and activate crawlers.",
  };
}

/**
 * Create, enable, or disable the five labeled player bots (CLI only).
 * Usage:
 *   npm run admin:player-bots -- ensure
 *   npm run admin:player-bots -- enable
 *   npm run admin:player-bots -- disable
 *   npm run admin:player-bots -- status
 *   npm run admin:player-bots -- strip-suffix
 */
import "dotenv/config";
import { pool } from "../db/pool.js";
import {
  ensurePlayerBots,
  listPlayerBots,
  setPlayerBotsEnabled,
  stripPlayerBotSuffixes,
} from "../economy/playerBots.js";

async function main() {
  const cmd = (process.argv[2] ?? "status").trim();
  try {
    if (cmd === "ensure") {
      const rows = await ensurePlayerBots();
      for (const row of rows) {
        console.log(
          `${row.nick} ${row.created ? "created" : "ready"} enabled=${row.enabled}`,
        );
      }
      return;
    }
    if (cmd === "enable" || cmd === "disable") {
      const rows = await setPlayerBotsEnabled(cmd === "enable");
      for (const row of rows) {
        console.log(`${row.nick} enabled=${row.enabled}`);
      }
      return;
    }
    if (cmd === "strip-suffix") {
      const rows = await stripPlayerBotSuffixes();
      for (const row of rows) {
        console.log(
          row.skipped
            ? `${row.officialNick} skipped (${row.skipped})`
            : `${row.previousNick} -> ${row.nick}`,
        );
      }
      if (rows.some((row) => row.skipped && row.skipped !== "no -bot suffix")) {
        process.exitCode = 1;
      }
      return;
    }
    if (cmd === "status") {
      const rows = await listPlayerBots();
      if (rows.length === 0) {
        console.log("No labeled player bots");
        return;
      }
      for (const row of rows) {
        console.log(`${row.nick} enabled=${row.enabled}`);
      }
      return;
    }
    console.error(
      "Usage: npm run admin:player-bots -- ensure|enable|disable|status|strip-suffix",
    );
    process.exit(1);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Failed: ${message}`);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

main();

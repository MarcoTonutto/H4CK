/**
 * Dry-run (default) / apply reconversion of F.I.G.A. best_score from legacy
 * ×2.3 full-bonus totals to linear 100×n full-bonus totals.
 *
 * Usage:
 *   DATABASE_URL=... npx tsx apps/server/scripts/figa-reconvert-scores-dry-run.ts
 *   DATABASE_URL=... npx tsx apps/server/scripts/figa-reconvert-scores-dry-run.ts --apply
 *
 * Does not touch badges, champion_account_id, prize_takeovers, or money.
 */
import "dotenv/config";
import {
  figaInvertLegacyFullBonusLevels,
  figaLinearFullBonusRunScore,
  figaReconvertLegacyFullBonusScore,
} from "@h4ck/shared";
import { pool } from "../src/db/pool.js";

const apply = process.argv.includes("--apply");

async function main(): Promise<void> {
  const { rows } = await pool.query<{
    account_id: string;
    nick: string | null;
    best_score: string;
    has_champion_badge: boolean;
  }>(
    `SELECT p.account_id, u.nick, p.best_score::text, p.has_champion_badge
     FROM figa_player p
     LEFT JOIN userfaces_profiles u ON u.account_id = p.account_id
     WHERE p.best_score > 0
     ORDER BY p.best_score DESC, p.updated_at ASC, p.account_id ASC`,
  );

  const { rows: metaRows } = await pool.query<{
    champion_account_id: string | null;
    prize_takeovers: number;
  }>(`SELECT champion_account_id, prize_takeovers FROM figa_meta WHERE id = 1`);

  console.log(apply ? "MODE=apply" : "MODE=dry-run");
  console.log(
    "champion_account_id=",
    metaRows[0]?.champion_account_id ?? null,
    "prize_takeovers=",
    metaRows[0]?.prize_takeovers ?? null,
  );
  console.log(
    [
      "nick",
      "old_score",
      "levels",
      "new_score",
      "exact",
      "badge",
    ].join("\t"),
  );

  const updates: { accountId: string; newScore: string; levels: number }[] =
    [];
  const unmatched: { nick: string; score: string }[] = [];

  for (const row of rows) {
    const nick = row.nick ?? row.account_id.slice(0, 8);
    const recon = figaReconvertLegacyFullBonusScore(row.best_score);
    if (!recon) {
      const levels = figaInvertLegacyFullBonusLevels(row.best_score);
      unmatched.push({ nick, score: row.best_score });
      console.log(
        [
          nick,
          row.best_score,
          levels ?? "?",
          "UNMATCHED",
          "no",
          row.has_champion_badge ? "yes" : "no",
        ].join("\t"),
      );
      continue;
    }
    console.log(
      [
        nick,
        row.best_score,
        recon.levels,
        recon.newScore,
        "yes",
        row.has_champion_badge ? "yes" : "no",
      ].join("\t"),
    );
    if (row.best_score !== recon.newScore) {
      updates.push({
        accountId: row.account_id,
        newScore: recon.newScore,
        levels: recon.levels,
      });
    }
  }

  if (unmatched.length > 0) {
    console.error(
      `ERROR: ${unmatched.length} score(s) not exact legacy full-bonus; aborting apply.`,
    );
    if (apply) {
      process.exitCode = 1;
      return;
    }
  }

  console.log(`Would update ${updates.length} row(s).`);
  console.log(
    "Expected order after convert (full-bonus linear): Turbo 38→111150, PlacidOne 31→74400, toto2 8→5400, tototun 2→450",
  );

  if (!apply) {
    console.log("Dry run only; no writes.");
    return;
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const u of updates) {
      await client.query(
        `UPDATE figa_player
         SET best_score = $2::numeric, updated_at = now()
         WHERE account_id = $1 AND best_score = $3::numeric`,
        [
          u.accountId,
          u.newScore,
          // re-read safety: only if still the old value — pass via join in batch
          // Using newScore alone is wrong; store old from loop:
          rows.find((r) => r.account_id === u.accountId)!.best_score,
        ],
      );
    }
    await client.query("COMMIT");
    console.log(`Applied ${updates.length} update(s). Champion/meta untouched.`);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });

/**
 * Labeled player bots: official -bot names, public search, admin flag,
 * Admin rename uniqueness (with or without the suffix), command line
 * strip-suffix, and at least one worker action.
 */
import "dotenv/config";
import {
  PLAYER_BOT_NICKS,
  PLAYER_BOT_NICK_SUFFIX,
  USERFACES_NICK_PATTERN,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { registerAccount } from "../auth/service.js";
import { grantAdminByNick } from "../economy/admin.js";
import { adminRenameNick } from "../economy/admin.js";
import { getAdminPlayerDetail, listAdminPlayers } from "../economy/admin.js";
import { tickPlayerBots } from "../economy/playerBotActions.js";
import {
  ensurePlayerBots,
  setPlayerBotsEnabled,
  stripPlayerBotSuffixes,
} from "../economy/playerBots.js";
import { ensureGamberoSeeded } from "../gambero/service.js";
import { getProfileByNick } from "../social/profile.js";
import { searchPublicProfiles } from "../social/profileView.js";
import { upsertMyProfile } from "../social/profile.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

function statusOf(err: unknown): number {
  if (err && typeof err === "object" && "statusCode" in err) {
    return Number((err as { statusCode: number }).statusCode);
  }
  return 0;
}

async function makePlayer(email: string, nick: string): Promise<string> {
  const created = await registerAccount(email, "smoketest-password", {
    acceptLegal: true,
  });
  await upsertMyProfile(created.user.id, nick, "smoke");
  return created.user.id;
}

async function main() {
  await ensureGamberoSeeded();
  const stamp = Date.now();

  const bots = await ensurePlayerBots();
  assert(bots.length === 5, "five labeled bots");
  for (const nick of PLAYER_BOT_NICKS) {
    assert(
      bots.some((row) => row.nick === nick),
      `roster includes ${nick}`,
    );
    const profile = await getProfileByNick(nick);
    assert(profile?.nick === nick, `public profile ${nick}`);
    const hits = await searchPublicProfiles(nick, 10);
    assert(
      hits.some((hit) => hit.nick === nick),
      `search finds ${nick}`,
    );
    const wire = JSON.stringify(profile);
    assert(!wire.includes("isBot") && !wire.includes("is_bot"), "no public bot flag");
  }

  const adminNick = `AdmBot${stamp}`.slice(0, 24);
  const adminId = await makePlayer(
    `smoke-bot-admin-${stamp}@example.com`,
    adminNick,
  );
  await grantAdminByNick(adminNick);

  const listed = await listAdminPlayers(adminId, {
    query: "Kira-bot",
    limit: 10,
    offset: 0,
  });
  const kira = listed.players.find((p) => p.nick === "Kira-bot");
  assert(kira?.isBot === true, "admin list marks Kira-bot");
  const detail = await getAdminPlayerDetail(adminId, kira!.accountId);
  assert(detail.isBot === true, "admin detail marks bot");
  assert(detail.botEnabled === true, "bot starts enabled");

  const humanNick = `Hum${stamp}`.slice(0, 24);
  const humanId = await makePlayer(
    `smoke-bot-human-${stamp}@example.com`,
    humanNick,
  );

  let hyphenRejected = false;
  try {
    await upsertMyProfile(humanId, "Human-bot", "no");
  } catch (err) {
    hyphenRejected = statusOf(err) === 400 || statusOf(err) === 409;
  }
  assert(hyphenRejected, "human cannot take a -bot name");
  assert(!USERFACES_NICK_PATTERN.test("Kira-bot"), "normal pattern rejects hyphen");

  const renamedHuman = `Ren${stamp}`.slice(0, 24);
  const renamed = await adminRenameNick(adminId, humanId, renamedHuman);
  assert(renamed.nick === renamedHuman, "admin renamed player");
  const audit = await pool.query(
    `SELECT 1 FROM admin_audit_log
     WHERE action = 'rename_nick' AND target_account_id = $1`,
    [humanId],
  );
  assert(audit.rows.length === 1, "rename audited");

  let taken = false;
  try {
    await adminRenameNick(adminId, humanId, adminNick);
  } catch (err) {
    taken = statusOf(err) === 409;
  }
  assert(taken, "rename uniqueness");

  const noSuffix = await adminRenameNick(adminId, kira!.accountId, "Kira");
  assert(noSuffix.nick === "Kira", "admin can drop -bot from a bot");
  const stillBot = await getAdminPlayerDetail(adminId, kira!.accountId);
  assert(stillBot.isBot === true, "bot without suffix stays labeled in Admin");
  await ensurePlayerBots();
  const keptNoSuffix = await getProfileByNick("Kira");
  assert(keptNoSuffix?.nick === "Kira", "ensure does not restore the suffix");
  let humanTakesBotName = false;
  try {
    await adminRenameNick(adminId, humanId, "Kira-bot");
  } catch (err) {
    humanTakesBotName = statusOf(err) === 400 || statusOf(err) === 409;
  }
  assert(humanTakesBotName, "humans still cannot take a -bot name");

  const botRenamed = await adminRenameNick(
    adminId,
    kira!.accountId,
    "KiraBot-bot",
  );
  assert(botRenamed.nick === "KiraBot-bot", "bot renamed with suffix");
  await ensurePlayerBots();
  const botCount = await pool.query<{ n: string }>(
    `SELECT COUNT(*)::text AS n FROM accounts WHERE is_bot = TRUE`,
  );
  assert(Number(botCount.rows[0]?.n ?? 0) === 5, "ensure keeps five bots after rename");
  const stillRenamed = await getProfileByNick("KiraBot-bot");
  assert(stillRenamed?.nick === "KiraBot-bot", "ensure does not reset a renamed bot");
  await adminRenameNick(adminId, kira!.accountId, "Kira-bot");

  const stripped = await stripPlayerBotSuffixes();
  for (const row of stripped) {
    assert(
      row.skipped === null &&
        row.nick === row.officialNick.slice(0, -PLAYER_BOT_NICK_SUFFIX.length),
      `strip-suffix renames ${row.officialNick} (${row.skipped ?? row.nick})`,
    );
  }
  const strippedAgain = await stripPlayerBotSuffixes();
  assert(
    strippedAgain.every((row) => row.skipped === "no -bot suffix"),
    "strip-suffix is idempotent",
  );
  const stripAudit = await pool.query<{ n: string }>(
    `SELECT COUNT(*)::text AS n FROM admin_audit_log
     WHERE action = 'rename_nick' AND actor_label = 'cli'
       AND created_at > now() - interval '1 minute'`,
  );
  assert(Number(stripAudit.rows[0]?.n ?? 0) >= 5, "strip-suffix audited as cli");
  for (const row of stripped) {
    const bot = await getProfileByNick(row.nick!);
    await adminRenameNick(adminId, bot!.accountId, row.officialNick);
  }

  await tickPlayerBots();
  const acted = await pool.query<{ n: string }>(
    `SELECT COUNT(*)::text AS n
     FROM accounts a
     JOIN player_state ps ON ps.account_id = a.id
     LEFT JOIN installed_apps ia ON ia.account_id = a.id
     LEFT JOIN hack_jobs hj ON hj.attacker_id = a.id
     WHERE a.is_bot = TRUE
       AND (
         ps.active_job_id IS NOT NULL
         OR ia.app_id IS NOT NULL
         OR hj.id IS NOT NULL
       )`,
  );
  assert(Number(acted.rows[0]?.n ?? 0) > 0, "bots performed at least one action");

  await setPlayerBotsEnabled(false);
  const disabled = await pool.query<{ n: string }>(
    `SELECT COUNT(*)::text AS n FROM player_bots WHERE enabled = TRUE`,
  );
  assert(Number(disabled.rows[0]?.n ?? 0) === 0, "bots disabled");
  await setPlayerBotsEnabled(true);

  console.log("SMOKE OK: player-bots");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });

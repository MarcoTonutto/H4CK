/**
 * Local smoke for Admin: CLI grant/revoke, non-admin 403, money/app edits,
 * block closes sessions, delete requires explicit confirmation.
 */
import "dotenv/config";
import {
  ADMIN_DELETE_CONFIRM_PHRASE,
  ADMIN_SERVER_AXIS_MAX_LEVEL,
  GAMBERO_ACCOUNT_ID,
  STEAL_LOOT_MAX_LEVEL,
  memoryCapForLevel,
  GAMBERO_NICK,
  STORE_CATALOG_IDS,
} from "@h4ck/shared";
import { ensureGamberoSeeded } from "../gambero/service.js";
import { pool } from "../db/pool.js";
import {
  createSessionToken,
  hashPassword,
  hashToken,
} from "../auth/crypto.js";
import {
  adminAdjustMoney,
  adminAdjustStockShares,
  adminBlockAccount,
  adminDeleteAccount,
  adminMuteAccount,
  adminSetServerLevels,
  adminUnmuteAccount,
  adminUnlockApp,
  assertAdminAccount,
  getAdminGameStats,
  getAdminPlayerDetail,
  grantAdminByNick,
  listAdminPlayers,
  revokeAdminByNick,
} from "../economy/admin.js";
import {
  adminIgnoreReport,
  adminMuteFromReport,
  listAdminReports,
} from "../economy/adminReports.js";
import { ensureNpcCompanyListings } from "../economy/stockAndTonic.js";
import { reportNick } from "../social/relations.js";
import { resetAllActionRateLimitsForTests } from "../security/actionRateLimit.js";
import { loginAccount } from "../auth/service.js";
import { config } from "../config.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function makeAccount(
  tag: string,
  nick: string,
): Promise<{ id: string; email: string; nick: string }> {
  const stamp = `${Date.now()}`.slice(-8);
  const email = `smoke-admin-${tag}-${stamp}@example.com`;
  const passwordHash = await hashPassword("smoketest-password");
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash)
     VALUES ($1, $2)
     RETURNING id`,
    [email, passwordHash],
  );
  const accountId = rows[0]!.id;
  await pool.query(`INSERT INTO player_state (account_id, money) VALUES ($1, 500)`, [
    accountId,
  ]);
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0)`,
    [accountId],
  );
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
     VALUES ($1, $2, lower($2), '')`,
    [accountId, nick],
  );
  return { id: accountId, email, nick };
}

async function insertSession(accountId: string): Promise<string> {
  const token = createSessionToken();
  const tokenHash = hashToken(token);
  const expiresAt = new Date(
    Date.now() + config.sessionTtlSeconds * 1000,
  ).toISOString();
  await pool.query(
    `INSERT INTO sessions (account_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [accountId, tokenHash, expiresAt],
  );
  return token;
}

async function main() {
  const stamp = `${Date.now()}`.slice(-6);
  const adminNick = `Adm${stamp}`;
  const playerNick = `Ply${stamp}`;
  const otherNick = `Oth${stamp}`;

  const admin = await makeAccount("admin", adminNick);
  const player = await makeAccount("player", playerNick);
  const other = await makeAccount("other", otherNick);

  // Non-admin must be refused before grant.
  let refused = false;
  try {
    await assertAdminAccount(player.id);
  } catch (err: unknown) {
    refused =
      err instanceof Error &&
      typeof err === "object" &&
      "statusCode" in err &&
      Number((err as { statusCode: number }).statusCode) === 403;
  }
  assert(refused, "non-admin assertAdminAccount must be 403");

  refused = false;
  try {
    await listAdminPlayers(player.id, "");
  } catch (err: unknown) {
    refused =
      !!err &&
      typeof err === "object" &&
      "statusCode" in err &&
      Number((err as { statusCode: number }).statusCode) === 403;
  }
  assert(refused, "non-admin list players must be 403");

  const granted = await grantAdminByNick(adminNick);
  assert(granted.accountId === admin.id, "grant targets admin account");

  const { rows: adminFlag } = await pool.query<{ is_admin: boolean }>(
    `SELECT is_admin FROM accounts WHERE id = $1`,
    [admin.id],
  );
  assert(adminFlag[0]?.is_admin === true, "is_admin true after grant");

  const { rows: adminApp } = await pool.query<{ app_id: string }>(
    `SELECT app_id FROM installed_apps WHERE account_id = $1 AND app_id = 'admin'`,
    [admin.id],
  );
  assert(adminApp.length === 1, "Admin app installed on grant");

  // Admin app must never be in Store catalog.
  assert(
    !(STORE_CATALOG_IDS as readonly string[]).includes("admin"),
    "Admin must not be in Store catalog",
  );

  await assertAdminAccount(admin.id);
  const stats = await getAdminGameStats();
  assert(stats.playerCount >= 3, `playerCount ${stats.playerCount}`);
  assert(stats.adminCount >= 1, `adminCount ${stats.adminCount}`);
  assert(
    Number.isFinite(stats.moneyInCirculation),
    "moneyInCirculation finite",
  );
  assert(
    Number.isFinite(stats.pendingReportCount),
    "pendingReportCount finite",
  );

  const listed = await listAdminPlayers(admin.id, {
    query: playerNick,
    limit: 25,
    offset: 0,
    sort: "createdAt",
    order: "desc",
  });
  assert(listed.total >= 1, "search finds player");
  assert(
    listed.players.some((p) => p.accountId === player.id),
    "player in list",
  );
  assert(
    !listed.players.some((p) => p.nick === "Gambero"),
    "Gambero must not appear in Admin player list",
  );
  const listedPlayer = listed.players.find((p) => p.accountId === player.id)!;
  assert(
    typeof listedPlayer.playerLevel === "number",
    "list item has playerLevel",
  );
  assert(
    typeof listedPlayer.netWorth === "number",
    "list item has netWorth",
  );
  assert(
    listedPlayer.serverLevels != null &&
      typeof listedPlayer.serverLevels.memoryLevel === "number",
    "list item has serverLevels",
  );
  assert(
    typeof listedPlayer.stock.shareCount === "number",
    "list item has stock summary",
  );

  await ensureGamberoSeeded();
  const gamberoListed = await listAdminPlayers(admin.id, GAMBERO_NICK);
  assert(
    !gamberoListed.players.some((p) => p.accountId === GAMBERO_ACCOUNT_ID),
    "Admin player list omits Gambero NPC mailbox",
  );
  let gamberoDetailBlocked = false;
  try {
    await getAdminPlayerDetail(admin.id, GAMBERO_ACCOUNT_ID);
  } catch (err) {
    gamberoDetailBlocked =
      err instanceof Error &&
      "statusCode" in err &&
      (err as { statusCode: number }).statusCode === 404;
  }
  assert(gamberoDetailBlocked, "Admin detail refuses Gambero NPC mailbox");

  const before = await getAdminPlayerDetail(admin.id, player.id);
  assert(before.money === 500, `money before ${before.money}`);
  assert(before.installedApps.includes("userfaces"), "userfaces installed");
  assert(before.netWorth === 500, `netWorth before ${before.netWorth}`);
  assert(before.playerLevel === 0, `playerLevel ${before.playerLevel}`);
  assert(before.reportCount === 0, "reportCount starts at 0");
  assert(before.figaHasSuspectRuns === false, "no suspect F.I.G.A. runs");
  assert(before.company === null, "no company yet");
  assert(before.aiAgentCount === 0, "no AI Agents yet");

  const money = await adminAdjustMoney(admin.id, player.id, 250, "smoke grant");
  assert(money.balanceAfter === 750, `balanceAfter ${money.balanceAfter}`);

  assert(
    ADMIN_SERVER_AXIS_MAX_LEVEL.loot === STEAL_LOOT_MAX_LEVEL,
    "Data Yield admin cap is the shared design cap",
  );
  const setLevels = await adminSetServerLevels(admin.id, player.id, {
    memoryLevel: 3,
    powerLevel: 5,
    speedLevel: 2,
    securityLevel: 1,
    lootLevel: 4,
  });
  assert(setLevels.hasServer, "Disk 3 gives a server");
  assert(
    setLevels.memoryCap === memoryCapForLevel(3),
    `memory cap ${setLevels.memoryCap}`,
  );
  const afterLevels = await getAdminPlayerDetail(admin.id, player.id);
  assert(
    afterLevels.serverLevels.hasServer &&
      afterLevels.serverLevels.memoryLevel === 3 &&
      afterLevels.serverLevels.powerLevel === 5 &&
      afterLevels.serverLevels.speedLevel === 2 &&
      afterLevels.serverLevels.securityLevel === 1 &&
      afterLevels.serverLevels.lootLevel === 4,
    "detail shows admin ServerHub levels",
  );
  assert(afterLevels.money === 750, "setting levels moves no money");
  const levelAudit = await pool.query<{ detail: { previous: { powerLevel: number } } }>(
    `SELECT detail FROM admin_audit_log
     WHERE action = 'set_server_levels' AND target_account_id = $1`,
    [player.id],
  );
  assert(levelAudit.rows.length === 1, "ServerHub levels audited");
  assert(
    levelAudit.rows[0]!.detail.previous.powerLevel === 0,
    "audit keeps previous levels",
  );
  for (const bad of [
    { memoryLevel: 1, powerLevel: 0, speedLevel: 0, securityLevel: 0, lootLevel: STEAL_LOOT_MAX_LEVEL + 1 },
    { memoryLevel: ADMIN_SERVER_AXIS_MAX_LEVEL.memory + 1, powerLevel: 0, speedLevel: 0, securityLevel: 0, lootLevel: 0 },
    { memoryLevel: 0, powerLevel: 1, speedLevel: 0, securityLevel: 0, lootLevel: 0 },
    { memoryLevel: 1, powerLevel: -1, speedLevel: 0, securityLevel: 0, lootLevel: 0 },
  ]) {
    let rejected = false;
    try {
      await adminSetServerLevels(admin.id, player.id, bad);
    } catch (err) {
      rejected = (err as { statusCode?: number }).statusCode === 400;
    }
    assert(rejected, `invalid ServerHub levels rejected ${JSON.stringify(bad)}`);
  }
  let nonAdminLevels = false;
  try {
    await adminSetServerLevels(other.id, player.id, {
      memoryLevel: 1,
      powerLevel: 0,
      speedLevel: 0,
      securityLevel: 0,
      lootLevel: 0,
    });
  } catch (err) {
    nonAdminLevels = (err as { statusCode?: number }).statusCode === 403;
  }
  assert(nonAdminLevels, "non-admin cannot set ServerHub levels");
  await pool.query(
    `UPDATE player_state SET memory_used = 2000 WHERE account_id = $1`,
    [player.id],
  );
  const shrunk = await adminSetServerLevels(admin.id, player.id, {
    memoryLevel: 1,
    powerLevel: 0,
    speedLevel: 0,
    securityLevel: 0,
    lootLevel: 0,
  });
  assert(shrunk.memoryCap === 2000, "Disk never shrinks below stored data");
  await pool.query(
    `UPDATE player_state SET memory_used = 0 WHERE account_id = $1`,
    [player.id],
  );
  const removed = await adminSetServerLevels(admin.id, player.id, {
    memoryLevel: 0,
    powerLevel: 0,
    speedLevel: 0,
    securityLevel: 0,
    lootLevel: 0,
  });
  assert(!removed.hasServer, "Disk 0 removes the server");
  assert(
    removed.memoryCap === memoryCapForLevel(0),
    `no-server cap ${removed.memoryCap}`,
  );

  await adminUnlockApp(admin.id, player.id, "moneybank");
  const afterUnlock = await getAdminPlayerDetail(admin.id, player.id);
  assert(
    afterUnlock.installedApps.includes("moneybank"),
    "moneybank unlocked",
  );
  assert(
    afterUnlock.recentActions.some(
      (a) => a.kind === "money" && a.ledgerKind === "admin_adjust",
    ),
    "recent actions include admin_adjust",
  );

  await resetAllActionRateLimitsForTests();
  const firstReport = await reportNick(
    other.id,
    playerNick,
    "spam",
    "queue smoke",
  );
  const pending = await listAdminReports(admin.id, "pending");
  assert(
    pending.reports.some((r) => r.id === firstReport.id),
    "new report in moderation queue",
  );
  await adminIgnoreReport(admin.id, firstReport.id);
  const afterIgnore = await listAdminReports(admin.id, "ignored");
  assert(
    afterIgnore.reports.some((r) => r.id === firstReport.id),
    "ignored report listed",
  );

  await resetAllActionRateLimitsForTests();
  const muteReport = await reportNick(
    other.id,
    playerNick,
    "harassment",
    "mute smoke",
  );
  const muted = await adminMuteFromReport(admin.id, muteReport.id, 1, "smoke mute");
  assert(typeof muted.mutedUntil === "string", "mute until");
  const { rows: muteRows } = await pool.query<{ muted_until: Date }>(
    `SELECT muted_until FROM account_moderation
     WHERE account_id = $1 AND muted_until > now()`,
    [player.id],
  );
  assert(muteRows.length === 1, "global mute row");

  await adminUnmuteAccount(admin.id, player.id, "smoke unmute after report");
  const cardMute = await adminMuteAccount(
    admin.id,
    player.id,
    6,
    "smoke card mute",
  );
  assert(typeof cardMute.mutedUntil === "string", "card mute until");
  const mutedDetail = await getAdminPlayerDetail(admin.id, player.id);
  assert(mutedDetail.muted === true, "detail shows muted");
  assert(mutedDetail.mutedUntil != null, "detail mutedUntil set");
  await adminUnmuteAccount(admin.id, player.id, "smoke card unmute");
  const unmutedDetail = await getAdminPlayerDetail(admin.id, player.id);
  assert(unmutedDetail.muted === false, "detail unmuted");

  let moneyMemoRejected = false;
  try {
    await adminAdjustMoney(admin.id, player.id, 1, "   ");
  } catch (err: unknown) {
    moneyMemoRejected =
      !!err &&
      typeof err === "object" &&
      "statusCode" in err &&
      Number((err as { statusCode: number }).statusCode) === 400;
  }
  assert(moneyMemoRejected, "blank money reason must be 400");

  await ensureNpcCompanyListings();
  const detailForStock = await getAdminPlayerDetail(admin.id, player.id);
  assert(
    Array.isArray(detailForStock.stockHoldings),
    "detail includes stockHoldings",
  );
  assert(
    detailForStock.listedCompanies.length > 0,
    "detail lists companies for stock edit",
  );
  const listing = detailForStock.listedCompanies.find(
    (row) => row.bankInventory >= 25,
  );
  assert(listing, "need a listing with bank inventory");
  const priceBefore = listing!.price;
  const bankBefore = listing!.bankInventory;
  const grant = await adminAdjustStockShares(admin.id, player.id, {
    listingId: listing!.listingId,
    side: "grant",
    qty: 10,
    reason: "smoke stock grant",
  });
  assert(grant.sharesAfter === 10, `grant sharesAfter ${grant.sharesAfter}`);
  assert(grant.bankInventoryAfter === bankBefore - 10, "bank reduced on grant");
  assert(grant.price === priceBefore, "grant does not move listing price");
  const afterGrant = await getAdminPlayerDetail(admin.id, player.id);
  assert(afterGrant.stock.shareCount === 10, "portfolio shareCount after grant");
  assert(
    afterGrant.stockHoldings.some(
      (row) => row.listingId === listing!.listingId && row.shares === 10,
    ),
    "holding row after grant",
  );
  const { rows: priceRows } = await pool.query<{ price: string }>(
    `SELECT price::text FROM stock_listings WHERE id = $1`,
    [listing!.listingId],
  );
  assert(Number(priceRows[0]!.price) === priceBefore, "listing price unchanged");
  const revoke = await adminAdjustStockShares(admin.id, player.id, {
    listingId: listing!.listingId,
    side: "revoke",
    qty: 4,
    reason: "smoke stock revoke",
  });
  assert(revoke.sharesAfter === 6, `revoke sharesAfter ${revoke.sharesAfter}`);
  assert(
    revoke.bankInventoryAfter === bankBefore - 6,
    "bank restored on partial revoke",
  );
  const { rows: tradeFeeRows } = await pool.query<{ fee: string }>(
    `SELECT fee::text FROM stock_trades
     WHERE listing_id = $1 AND account_id = $2
     ORDER BY created_at DESC
     LIMIT 2`,
    [listing!.listingId, player.id],
  );
  assert(tradeFeeRows.length === 2, "admin stock writes trade history");
  assert(
    tradeFeeRows.every((row) => Number(row.fee) === 0),
    "admin stock trades are fee 0",
  );

  // Non-admin still cannot adjust money.
  refused = false;
  try {
    await adminAdjustMoney(player.id, other.id, 10, "should fail");
  } catch (err: unknown) {
    refused =
      !!err &&
      typeof err === "object" &&
      "statusCode" in err &&
      Number((err as { statusCode: number }).statusCode) === 403;
  }
  assert(refused, "non-admin money adjust must be 403");

  await insertSession(player.id);
  await insertSession(player.id);
  const { rows: sessionsBefore } = await pool.query<{ c: string }>(
    `SELECT COUNT(*)::text AS c FROM sessions WHERE account_id = $1`,
    [player.id],
  );
  assert(Number(sessionsBefore[0]?.c) >= 2, "sessions exist before block");

  const blocked = await adminBlockAccount(admin.id, player.id);
  assert(blocked.sessionsClosed >= 2, "block closes sessions");
  const { rows: sessionsAfter } = await pool.query<{ c: string }>(
    `SELECT COUNT(*)::text AS c FROM sessions WHERE account_id = $1`,
    [player.id],
  );
  assert(Number(sessionsAfter[0]?.c) === 0, "no sessions after block");

  let loginBlocked = false;
  try {
    await loginAccount(player.email, "smoketest-password");
  } catch (err: unknown) {
    loginBlocked =
      !!err &&
      typeof err === "object" &&
      "statusCode" in err &&
      Number((err as { statusCode: number }).statusCode) === 403;
  }
  assert(loginBlocked, "blocked account cannot log in");

  // Delete requires exact confirmation.
  let deleteRejected = false;
  try {
    await adminDeleteAccount(admin.id, other.id, "wrong", "DELETE");
  } catch (err: unknown) {
    deleteRejected =
      !!err &&
      typeof err === "object" &&
      "statusCode" in err &&
      Number((err as { statusCode: number }).statusCode) === 400;
  }
  assert(deleteRejected, "wrong identity rejects delete");

  await adminDeleteAccount(
    admin.id,
    other.id,
    otherNick,
    ADMIN_DELETE_CONFIRM_PHRASE,
  );
  const { rows: closed } = await pool.query<{
    email: string | null;
    anonymized_at: Date | null;
    nick: string | null;
  }>(
    `SELECT a.email, a.anonymized_at, p.nick
     FROM accounts a
     LEFT JOIN userfaces_profiles p ON p.account_id = a.id
     WHERE a.id = $1`,
    [other.id],
  );
  assert(closed.length === 1, "closed account row stays");
  assert(closed[0]?.email == null, "email removed");
  assert(closed[0]?.anonymized_at != null, "anonymized_at set");
  assert(closed[0]?.nick === "deleted" || closed[0]?.nick?.startsWith("deleted"), "public name is deleted");
  const closedDetail = await getAdminPlayerDetail(admin.id, other.id);
  assert(closedDetail.anonymizedAt != null, "detail anonymizedAt set");
  assert(closedDetail.email == null, "detail email removed");

  let selfCloseBlocked = false;
  try {
    await adminDeleteAccount(
      admin.id,
      admin.id,
      adminNick,
      ADMIN_DELETE_CONFIRM_PHRASE,
    );
  } catch (err: unknown) {
    selfCloseBlocked =
      !!err &&
      typeof err === "object" &&
      "statusCode" in err &&
      Number((err as { statusCode: number }).statusCode) === 400;
  }
  assert(selfCloseBlocked, "admin cannot anonymize self");

  const { rows: audit } = await pool.query<{ action: string }>(
    `SELECT action FROM admin_audit_log
     WHERE target_account_id = $1 OR detail->>'email' IS NOT NULL
     ORDER BY created_at DESC
     LIMIT 20`,
    [player.id],
  );
  const actions = new Set(audit.map((r) => r.action));
  assert(actions.has("adjust_money"), "audit adjust_money");
  assert(actions.has("unlock_app"), "audit unlock_app");
  assert(actions.has("block_account"), "audit block_account");
  assert(actions.has("mute_account"), "audit mute_account");
  assert(actions.has("unmute_account"), "audit unmute_account");
  assert(actions.has("stock_grant"), "audit stock_grant");
  assert(actions.has("stock_revoke"), "audit stock_revoke");
  const { rows: reportAudit } = await pool.query<{ action: string }>(
    `SELECT action FROM admin_audit_log WHERE action LIKE 'report_%' LIMIT 10`,
  );
  const reportActions = new Set(reportAudit.map((r) => r.action));
  assert(reportActions.has("report_ignore"), "audit report_ignore");
  assert(reportActions.has("report_mute"), "audit report_mute");

  await revokeAdminByNick(adminNick);
  const { rows: revoked } = await pool.query<{ is_admin: boolean }>(
    `SELECT is_admin FROM accounts WHERE id = $1`,
    [admin.id],
  );
  assert(revoked[0]?.is_admin === false, "is_admin false after revoke");
  const { rows: adminAppGone } = await pool.query<{ app_id: string }>(
    `SELECT app_id FROM installed_apps WHERE account_id = $1 AND app_id = 'admin'`,
    [admin.id],
  );
  assert(adminAppGone.length === 0, "Admin app removed on revoke");

  refused = false;
  try {
    await assertAdminAccount(admin.id);
  } catch (err: unknown) {
    refused =
      !!err &&
      typeof err === "object" &&
      "statusCode" in err &&
      Number((err as { statusCode: number }).statusCode) === 403;
  }
  assert(refused, "revoked admin must be 403");

  console.log("SMOKE OK: admin");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });

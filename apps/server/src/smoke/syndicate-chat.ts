/**
 * Syndicate group chat: send/list, leader mute blocks send, Quiet Channel
 * history bump, report with UserFaces reasons.
 */
import "dotenv/config";
import {
  SYNDICATE_CHAT_HISTORY_BASE,
  SYNDICATE_CHAT_HISTORY_PER_QUIET_LEVEL,
  SYNDICATE_COORDINATOR_PRICE,
  SYNDICATE_CREATE_COST,
  SYNDICATE_UPGRADE_COSMETIC_BASE_COST,
  syndicateChatHistoryLimit,
  syndicateChatMuteMs,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import { installStoreApp } from "../economy/store.js";
import {
  acceptSyndicateInvite,
  createSyndicate,
  depositToSyndicateVault,
  inviteToSyndicate,
} from "../economy/syndicate.js";
import { buySyndicateUpgrade } from "../economy/syndicateUpgrades.js";
import {
  clearSyndicateChatRateLimitsForTests,
  countSyndicateChatUnread,
  listSyndicateChat,
  markSyndicateChatRead,
  muteSyndicateChatMember,
  reportSyndicateChatMessage,
  sendSyndicateChatMessage,
  unmuteSyndicateChatMember,
} from "../economy/syndicateChat.js";
import { getSyndicateStatus } from "../economy/syndicate.js";
import { upsertMyProfile } from "../social/profile.js";
import {
  isMessageNotificationKind,
  isShellExcludedNotificationKind,
} from "@h4ck/shared";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function makeAccount(tag: string): Promise<string> {
  const stamp = `${Date.now()}`.slice(-8);
  const email = `smoke-schat-${tag}-${stamp}@example.com`;
  const passwordHash = await hashPassword("smoketest-password");
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash)
     VALUES ($1, $2)
     RETURNING id`,
    [email, passwordHash],
  );
  const id = rows[0]!.id;
  await pool.query(`INSERT INTO player_state (account_id) VALUES ($1)`, [id]);
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0)`,
    [id],
  );
  await upsertMyProfile(id, `Sch${tag}${stamp}`.slice(0, 24));
  await pool.query(`UPDATE player_state SET money = $2 WHERE account_id = $1`, [
    id,
    SYNDICATE_COORDINATOR_PRICE +
      SYNDICATE_CREATE_COST +
      SYNDICATE_UPGRADE_COSMETIC_BASE_COST +
      20_000,
  ]);
  await installStoreApp(id, "syndicatecoordinator");
  return id;
}

async function main() {
  assert(
    syndicateChatHistoryLimit(0) === SYNDICATE_CHAT_HISTORY_BASE,
    "base history 200",
  );
  assert(
    syndicateChatHistoryLimit(1) ===
      SYNDICATE_CHAT_HISTORY_BASE + SYNDICATE_CHAT_HISTORY_PER_QUIET_LEVEL,
    "quiet +50",
  );
  assert(syndicateChatMuteMs(0) === 24 * 60 * 60 * 1000, "mute base 24h");

  await clearSyndicateChatRateLimitsForTests();
  const leader = await makeAccount("L");
  const member = await makeAccount("M");
  const stamp = `${Date.now()}`.slice(-6);
  await createSyndicate(leader, `Chat ${stamp}`);
  const nick = (
    await pool.query<{ nick: string }>(
      `SELECT nick FROM userfaces_profiles WHERE account_id = $1`,
      [member],
    )
  ).rows[0]!.nick;
  await inviteToSyndicate(leader, nick);
  const inviteId = (
    await pool.query<{ id: string }>(
      `SELECT id FROM syndicate_invites WHERE invitee_account_id = $1`,
      [member],
    )
  ).rows[0]!.id;
  await acceptSyndicateInvite(member, inviteId);

  assert(
    !isMessageNotificationKind("syndicate_chat_message"),
    "cipher not in Messages tray",
  );
  assert(
    isShellExcludedNotificationKind("syndicate_chat_message"),
    "cipher excluded from shell trays",
  );

  const sent = await sendSyndicateChatMessage(leader, "hello syndicate");
  assert(sent.message.body === "hello syndicate", "body stored");
  assert(
    typeof sent.message.senderAvatarUrl === "string" &&
      sent.message.senderAvatarUrl.length > 0,
    "sender avatar url present",
  );
  assert(sent.recipientIds.includes(member), "member is recipient");
  assert(
    (await countSyndicateChatUnread(member)) === 1,
    "member has 1 unread after leader send",
  );
  assert(
    (await getSyndicateStatus(member)).chatUnreadCount === 1,
    "status chatUnreadCount",
  );
  await markSyndicateChatRead(member);
  assert(
    (await countSyndicateChatUnread(member)) === 0,
    "unread cleared after mark read",
  );

  await clearSyndicateChatRateLimitsForTests();
  await sendSyndicateChatMessage(member, "hi leader");
  const history = await listSyndicateChat(member);
  assert(history.messages.length === 2, "two messages");
  assert(history.historyLimit === SYNDICATE_CHAT_HISTORY_BASE, "default limit");
  assert(history.myMutedUntil === null, "not muted");
  assert(
    (await countSyndicateChatUnread(member)) === 0,
    "list chat marks read",
  );

  await muteSyndicateChatMember(leader, member);
  const mutedView = await listSyndicateChat(member);
  assert(mutedView.myMutedUntil !== null, "member sees mute");
  await clearSyndicateChatRateLimitsForTests();
  let mutedBlocked = false;
  try {
    await sendSyndicateChatMessage(member, "should fail");
  } catch (err: unknown) {
    mutedBlocked =
      err instanceof Error &&
      (err as { code?: string }).code === "SYNDICATE_CHAT_MUTED";
  }
  assert(mutedBlocked, "muted member cannot send");

  await unmuteSyndicateChatMember(leader, member);
  await clearSyndicateChatRateLimitsForTests();
  await sendSyndicateChatMessage(member, "unmuted ok");

  const report = await reportSyndicateChatMessage(
    member,
    sent.message.id,
    "spam",
    "test report",
  );
  assert(typeof report.id === "string", "report id");

  // Quiet Channel raises history retention.
  await depositToSyndicateVault(
    leader,
    SYNDICATE_UPGRADE_COSMETIC_BASE_COST + 1_000,
  );
  await buySyndicateUpgrade(leader, "quiet_channel");
  const afterQuiet = await listSyndicateChat(leader);
  assert(
    afterQuiet.historyLimit ===
      SYNDICATE_CHAT_HISTORY_BASE + SYNDICATE_CHAT_HISTORY_PER_QUIET_LEVEL,
    "quiet bump history",
  );

  console.log("syndicate-chat smoke OK");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });

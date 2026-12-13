/**
 * Admin syndicate tools: kick (non-leader), purge chat, dissolve burns vault.
 */
import "dotenv/config";
import {
  SYNDICATE_COORDINATOR_PRICE,
  SYNDICATE_CREATE_COST,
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
import {
  clearSyndicateChatRateLimitsForTests,
  sendSyndicateChatMessage,
} from "../economy/syndicateChat.js";
import {
  adminDissolveSyndicate,
  adminKickFromSyndicate,
  adminPurgeSyndicateChat,
  grantAdminByNick,
} from "../economy/admin.js";
import { upsertMyProfile } from "../social/profile.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function makeAccount(tag: string, money: number): Promise<string> {
  const stamp = `${Date.now()}`.slice(-8);
  const email = `smoke-sadm-${tag}-${stamp}@example.com`;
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
  await upsertMyProfile(id, `Sad${tag}${stamp}`.slice(0, 24));
  await pool.query(`UPDATE player_state SET money = $2 WHERE account_id = $1`, [
    id,
    money,
  ]);
  await installStoreApp(id, "syndicatecoordinator");
  return id;
}

async function main() {
  const adminId = await makeAccount("A", SYNDICATE_COORDINATOR_PRICE + 10_000);
  const leader = await makeAccount(
    "L",
    SYNDICATE_COORDINATOR_PRICE + SYNDICATE_CREATE_COST + 80_000,
  );
  const member = await makeAccount("M", SYNDICATE_COORDINATOR_PRICE + 10_000);

  const adminNick = (
    await pool.query<{ nick: string }>(
      `SELECT nick FROM userfaces_profiles WHERE account_id = $1`,
      [adminId],
    )
  ).rows[0]!.nick;
  await grantAdminByNick(adminNick);

  const stamp = `${Date.now()}`.slice(-6);
  await createSyndicate(leader, `Adm ${stamp}`);
  const memberNick = (
    await pool.query<{ nick: string }>(
      `SELECT nick FROM userfaces_profiles WHERE account_id = $1`,
      [member],
    )
  ).rows[0]!.nick;
  await inviteToSyndicate(leader, memberNick);
  const inviteId = (
    await pool.query<{ id: string }>(
      `SELECT id FROM syndicate_invites WHERE invitee_account_id = $1`,
      [member],
    )
  ).rows[0]!.id;
  await acceptSyndicateInvite(member, inviteId);
  await depositToSyndicateVault(leader, 12_000);
  await clearSyndicateChatRateLimitsForTests();
  await sendSyndicateChatMessage(leader, "admin smoke line");

  const kicked = await adminKickFromSyndicate(adminId, member);
  assert(kicked.ok, "kick ok");
  const stillMember = await pool.query(
    `SELECT 1 FROM syndicate_members WHERE account_id = $1`,
    [member],
  );
  assert(stillMember.rows.length === 0, "member removed");

  await clearSyndicateChatRateLimitsForTests();
  await sendSyndicateChatMessage(leader, "second line");
  const purged = await adminPurgeSyndicateChat(adminId, leader);
  assert(purged.deleted >= 1, "purged messages");

  const dissolved = await adminDissolveSyndicate(adminId, leader);
  assert(dissolved.ok, "dissolve ok");
  const vault = await pool.query<{ vault_money: string; status: string }>(
    `SELECT vault_money::text, status FROM syndicates WHERE id = $1`,
    [dissolved.syndicateId],
  );
  assert(vault.rows[0]?.status === "dissolved", "dissolved status");
  assert(Number(vault.rows[0]?.vault_money ?? -1) === 0, "vault burned");

  console.log("syndicate-admin smoke OK");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });

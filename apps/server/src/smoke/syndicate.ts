/**
 * Syndicate Coordinator foundation: Store unlock, create cost, invite,
 * join requests, deposit, loot share, leave cooldown, succession, dissolve.
 */
import "dotenv/config";
import {
  SYNDICATE_COORDINATOR_PRICE,
  SYNDICATE_CREATE_COST,
  SYNDICATE_GROUP_ATTACK_SLOTS_COMPANY,
  SYNDICATE_GROUP_ATTACK_SLOTS_NATION,
  SYNDICATE_GROUP_STEAL_QTY_MAX,
  SYNDICATE_GROUP_STEAL_QTY_MIN,
  SYNDICATE_LEAVE_COOLDOWN_MS,
  SYNDICATE_MAX_MEMBERS,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import { installStoreApp } from "../economy/store.js";
import {
  acceptSyndicateInvite,
  acceptSyndicateJoinRequest,
  createSyndicate,
  declineSyndicateJoinRequest,
  depositToSyndicateVault,
  dissolveSyndicateAsLeader,
  getSyndicateStatus,
  inviteToSyndicate,
  leaveSyndicate,
  maybeSucceedOrDissolve,
  requestSyndicateJoin,
  searchActiveSyndicates,
  setSyndicateVaultLootShare,
  setSyndicateVice,
} from "../economy/syndicate.js";
import { upsertMyProfile } from "../social/profile.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function makeAccount(tag: string): Promise<string> {
  const stamp = `${Date.now()}`.slice(-8);
  const email = `smoke-syn-${tag}-${stamp}@example.com`;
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
  await upsertMyProfile(id, `Syn${tag}${stamp}`.slice(0, 24));
  return id;
}

async function fund(accountId: string, money: number): Promise<void> {
  await pool.query(`UPDATE player_state SET money = $2 WHERE account_id = $1`, [
    accountId,
    money,
  ]);
}

async function clearCooldown(accountId: string): Promise<void> {
  await pool.query(
    `UPDATE player_state SET syndicate_leave_cooldown_until = NULL WHERE account_id = $1`,
    [accountId],
  );
}

function errCode(err: unknown): string | undefined {
  if (err && typeof err === "object" && "code" in err) {
    return (err as { code: string }).code;
  }
  return undefined;
}

async function main() {
  assert(SYNDICATE_COORDINATOR_PRICE === 25_000, "Store unlock 25k");
  assert(SYNDICATE_CREATE_COST === 100_000, "create cost 100k");
  assert(SYNDICATE_MAX_MEMBERS === 20, "max 20 members");
  assert(SYNDICATE_GROUP_ATTACK_SLOTS_COMPANY === 3, "provisional company slots 3");
  assert(SYNDICATE_GROUP_ATTACK_SLOTS_NATION === 5, "provisional nation slots 5");
  assert(SYNDICATE_GROUP_STEAL_QTY_MIN === 50, "group steal min 50");
  assert(SYNDICATE_GROUP_STEAL_QTY_MAX === 250, "group steal max 250");
  assert(SYNDICATE_LEAVE_COOLDOWN_MS === 48 * 60 * 60 * 1000, "48h cooldown");

  const leaderId = await makeAccount("ldr");
  const memberId = await makeAccount("mem");
  const seekerId = await makeAccount("skr");
  const stamp = `${Date.now()}`.slice(-6);
  const nameAlpha = `Alpha ${stamp}`;
  const nameBeta = `Beta ${stamp}`;
  const nameGamma = `Gamma ${stamp}`;

  let blocked = false;
  try {
    await createSyndicate(leaderId, nameAlpha);
  } catch (err: unknown) {
    blocked = errCode(err) === "SYNDICATE_NOT_INSTALLED";
  }
  assert(blocked, "create requires installed app");

  const leaderBudget =
    SYNDICATE_COORDINATOR_PRICE + SYNDICATE_CREATE_COST * 4 + 50_000;
  await fund(leaderId, leaderBudget);
  await fund(memberId, SYNDICATE_COORDINATOR_PRICE + 20_000);
  await fund(seekerId, SYNDICATE_COORDINATOR_PRICE + 5_000);
  await installStoreApp(leaderId, "syndicatecoordinator");
  await installStoreApp(memberId, "syndicatecoordinator");
  await installStoreApp(seekerId, "syndicatecoordinator");

  let broke = false;
  try {
    await fund(leaderId, SYNDICATE_CREATE_COST - 1);
    await createSyndicate(leaderId, nameAlpha);
  } catch (err: unknown) {
    broke = errCode(err) === "INSUFFICIENT_FUNDS";
  }
  assert(broke, "create requires 100k");
  await fund(
    leaderId,
    SYNDICATE_CREATE_COST * 4 + 50_000,
  );

  const beforeCreate = await getSyndicateStatus(leaderId);
  const created = await createSyndicate(leaderId, nameAlpha);
  assert(created.inSyndicate, "leader in syndicate");
  assert(created.syndicate?.name === nameAlpha, "name set");
  assert(created.syndicate?.myRole === "leader", "leader role");
  assert(created.syndicate?.vaultMoney === 0, "vault starts empty");
  assert(
    created.money === beforeCreate.money - SYNDICATE_CREATE_COST,
    "create debit 100k",
  );
  assert(created.constants.createCost === SYNDICATE_CREATE_COST, "createCost wire");

  const dupName = await (async () => {
    try {
      const other = await makeAccount("dup");
      await fund(other, SYNDICATE_COORDINATOR_PRICE + SYNDICATE_CREATE_COST);
      await installStoreApp(other, "syndicatecoordinator");
      await createSyndicate(other, nameAlpha);
      return false;
    } catch (err: unknown) {
      return errCode(err) === "SYNDICATE_NAME_TAKEN";
    }
  })();
  assert(dupName, "active name unique");

  const memberProfile = await pool.query<{ nick: string }>(
    `SELECT nick FROM userfaces_profiles WHERE account_id = $1`,
    [memberId],
  );
  const invited = await inviteToSyndicate(leaderId, memberProfile.rows[0]!.nick);
  assert(invited.syndicate!.invites.length >= 1, "invite listed");

  const statusMember = await getSyndicateStatus(memberId);
  assert(statusMember.pendingInvite, "invitee sees pending invite");
  const accepted = await acceptSyndicateInvite(
    memberId,
    statusMember.pendingInvite!.id,
  );
  assert(accepted.inSyndicate, "member joined");
  assert(accepted.syndicate?.memberCount === 2, "two members");

  await setSyndicateVice(leaderId, memberId);
  const withVice = await getSyndicateStatus(leaderId);
  assert(withVice.syndicate?.viceAccountId === memberId, "vice set");
  assert(
    withVice.syndicate?.members.some((m) => m.role === "vice"),
    "vice role on roster",
  );

  // Join request: seeker finds Alpha by partial name and requests entry
  const hitsByStamp = await searchActiveSyndicates(seekerId, stamp);
  assert(
    hitsByStamp.some((h) => h.name === nameAlpha),
    "partial case-insensitive syndicate search",
  );
  const hitsCase = await searchActiveSyndicates(seekerId, "aLpHa");
  assert(
    hitsCase.some((h) => h.name === nameAlpha),
    "syndicate search ignores case",
  );

  const requested = await requestSyndicateJoin(
    seekerId,
    withVice.syndicate!.id,
  );
  assert(requested.pendingJoinRequest?.syndicateName === nameAlpha, "pending join");

  const officerView = await getSyndicateStatus(leaderId);
  assert(
    officerView.syndicate!.joinRequests.some(
      (r) => r.applicantAccountId === seekerId,
    ),
    "leader sees join request",
  );
  const joinId = officerView.syndicate!.joinRequests.find(
    (r) => r.applicantAccountId === seekerId,
  )!.id;

  // Vice can decline (then re-request and leader accepts)
  await declineSyndicateJoinRequest(memberId, joinId);
  const afterDecline = await getSyndicateStatus(seekerId);
  assert(!afterDecline.pendingJoinRequest, "join declined");

  await requestSyndicateJoin(seekerId, withVice.syndicate!.id);
  const joinAgain = (await getSyndicateStatus(leaderId)).syndicate!.joinRequests.find(
    (r) => r.applicantAccountId === seekerId,
  )!;
  await acceptSyndicateJoinRequest(leaderId, joinAgain.id);
  const seekerIn = await getSyndicateStatus(seekerId);
  assert(seekerIn.inSyndicate, "seeker joined via request");
  assert(seekerIn.syndicate?.memberCount === 3, "three members");

  await depositToSyndicateVault(memberId, 10_000);
  const afterDeposit = await getSyndicateStatus(leaderId);
  assert(afterDeposit.syndicate?.vaultMoney === 10_000, "vault credited");
  const memberWallet = await pool.query<{ money: string }>(
    `SELECT money::text AS money FROM player_state WHERE account_id = $1`,
    [memberId],
  );
  assert(Number(memberWallet.rows[0]!.money) === 10_000, "wallet 10k after deposit");

  await setSyndicateVaultLootShare(leaderId, 25);
  const share = await getSyndicateStatus(leaderId);
  assert(share.syndicate?.vaultLootSharePct === 25, "loot share 25");

  let viceCannotShare = false;
  try {
    await setSyndicateVaultLootShare(memberId, 50);
  } catch (err: unknown) {
    viceCannotShare = errCode(err) === "SYNDICATE_FORBIDDEN";
  }
  assert(viceCannotShare, "vice cannot set loot share");

  // Leave seeker then member → cooldown → cannot create / join
  await leaveSyndicate(seekerId);
  await leaveSyndicate(memberId);
  const left = await getSyndicateStatus(memberId);
  assert(!left.inSyndicate, "member left");
  assert(left.cooldownUntil, "cooldown set");

  let cooldownBlocks = false;
  try {
    await createSyndicate(memberId, nameBeta);
  } catch (err: unknown) {
    cooldownBlocks = errCode(err) === "SYNDICATE_LEAVE_COOLDOWN";
  }
  assert(cooldownBlocks, "cooldown blocks create");

  let cooldownBlocksJoin = false;
  try {
    await requestSyndicateJoin(memberId, share.syndicate!.id);
  } catch (err: unknown) {
    cooldownBlocksJoin = errCode(err) === "SYNDICATE_LEAVE_COOLDOWN";
  }
  assert(cooldownBlocksJoin, "cooldown blocks join request");

  // Succession without Vice: age leader last_seen, dissolve when no active heir
  const alone = await getSyndicateStatus(leaderId);
  const synId = alone.syndicate!.id;
  await pool.query(
    `UPDATE syndicates
     SET leader_last_seen_at = now() - interval '31 days',
         vice_account_id = NULL
     WHERE id = $1`,
    [synId],
  );
  await pool.query(
    `UPDATE syndicate_members SET role = 'leader' WHERE syndicate_id = $1`,
    [synId],
  );

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const outcome = await maybeSucceedOrDissolve(client, synId);
    assert(outcome === "dissolved", "dissolves with no active heir");
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  const { rows: vaultRows } = await pool.query<{ vault_money: string; status: string }>(
    `SELECT vault_money::text AS vault_money, status FROM syndicates WHERE id = $1`,
    [synId],
  );
  assert(vaultRows[0]!.status === "dissolved", "status dissolved");
  assert(vaultRows[0]!.vault_money === "0", "vault burned");

  // Fresh dissolve by leader burns vault
  await clearCooldown(leaderId);
  await fund(leaderId, SYNDICATE_CREATE_COST * 2 + 20_000);
  await createSyndicate(leaderId, nameGamma);
  await depositToSyndicateVault(leaderId, 5_000);
  assert(
    (await getSyndicateStatus(leaderId)).syndicate?.vaultMoney === 5_000,
    "vault 5k",
  );
  await dissolveSyndicateAsLeader(leaderId);
  const afterDissolve = await getSyndicateStatus(leaderId);
  assert(!afterDissolve.inSyndicate, "leader out after dissolve");
  const { rows: gamma } = await pool.query<{ vault_money: string; status: string }>(
    `SELECT vault_money::text AS vault_money, status FROM syndicates WHERE name = $1`,
    [nameGamma],
  );
  assert(gamma[0]!.status === "dissolved", "gamma dissolved");
  assert(gamma[0]!.vault_money === "0", "gamma vault burned");
  // Name freed
  await clearCooldown(leaderId);
  await fund(leaderId, SYNDICATE_CREATE_COST + 1_000);
  const reuse = await createSyndicate(leaderId, nameGamma);
  assert(reuse.syndicate?.name === nameGamma, "dissolved name reusable");

  console.log("SMOKE OK: syndicate");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });

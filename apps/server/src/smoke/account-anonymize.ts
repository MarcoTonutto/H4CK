/**
 * Account close: personal data goes, history row stays, company and
 * syndicate follow the rules Marco chose.
 */
import "dotenv/config";
import {
  ACCOUNT_DELETE_CONFIRM_PHRASE,
  GAMBERO_ACCOUNT_ID,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { registerAccount } from "../auth/service.js";
import { anonymizeAccount, deleteOwnAccount } from "../auth/anonymize.js";
import { getProfileByNick } from "../social/profile.js";
import { searchPublicProfiles } from "../social/profileView.js";
import { listPersonList, addToPersonList } from "../social/personLists.js";
import { listConversations, openConversationWithNick } from "../social/chat.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

function statusOf(err: unknown): number {
  if (err && typeof err === "object" && "statusCode" in err) {
    return Number((err as { statusCode: number }).statusCode);
  }
  return 0;
}

async function makePlayer(label: string, stamp: string) {
  const created = await registerAccount(
    `smoke-close-${label}-${stamp}@example.com`,
    "smoketest-password",
    { acceptLegal: true },
  );
  const nick = `Cls${label}${stamp}`.slice(0, 24);
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
     VALUES ($1, $2, lower($2), 'hello')`,
    [created.user.id, nick],
  );
  await pool.query(
    `INSERT INTO player_state (account_id, money) VALUES ($1, 500)
     ON CONFLICT (account_id) DO UPDATE SET money = 500`,
    [created.user.id],
  );
  return { id: created.user.id, email: created.user.email, nick };
}

async function main() {
  const stamp = `${Date.now()}`.slice(-6);
  const ids: string[] = [];
  try {
    const plain = await makePlayer("a", stamp);
    ids.push(plain.id);

    let npcRefused: unknown;
    try {
      await anonymizeAccount({
        accountId: GAMBERO_ACCOUNT_ID,
        actorAccountId: null,
        actorLabel: "cli",
      });
    } catch (err) {
      npcRefused = err;
    }
    assert(statusOf(npcRefused) === 400, "NPC mailbox cannot be closed");

    let badPhrase: unknown;
    try {
      await deleteOwnAccount(plain.id, "smoketest-password", "delete");
    } catch (err) {
      badPhrase = err;
    }
    assert(statusOf(badPhrase) === 400, "wrong phrase is refused");
    assert(
      badPhrase instanceof Error &&
        badPhrase.message.includes(ACCOUNT_DELETE_CONFIRM_PHRASE),
      "phrase error names the required words",
    );

    let badPassword: unknown;
    try {
      await deleteOwnAccount(plain.id, "not-the-password", ACCOUNT_DELETE_CONFIRM_PHRASE);
    } catch (err) {
      badPassword = err;
    }
    assert(statusOf(badPassword) === 400, "wrong password is refused");

    const still = await pool.query<{ email: string | null }>(
      `SELECT email FROM accounts WHERE id = $1`,
      [plain.id],
    );
    assert(still.rows[0]?.email === plain.email, "refused close keeps the email");

    await pool.query(
      `INSERT INTO hack_jobs (
         attacker_id, hack_type, target_kind, target_id, target_label,
         ends_at, money_cost
       ) VALUES ($1, 'hidden_port', 'npc', 'cafe', 'Cafe', now() + interval '1 hour', 40)`,
      [plain.id],
    );
    await pool.query(
      `INSERT INTO ai_agents (account_id, slot_index, status, action, risk_band, duration_days)
       VALUES ($1, 1, 'active', 'steal', 'easy', 1)`,
      [plain.id],
    );
    await pool.query(
      `INSERT INTO market_bounties (
         poster_account_id, subject_kind, subject_id, subject_label,
         data_qty, price, escrow_amount, expires_at
       ) VALUES ($1, 'player', $2, 'Someone', 1, 10, 25, now() + interval '1 day')`,
      [plain.id, plain.id],
    );
    const packet = await pool.query<{ id: string }>(
      `INSERT INTO data_packets (
         owner_account_id, subject_kind, subject_id, subject_label, qty, source
       ) VALUES ($1, 'npc', 'cafe', 'Cafe', 1, 'steal')
       RETURNING id`,
      [plain.id],
    );
    await pool.query(
      `INSERT INTO market_listings (
         seller_account_id, packet_id, subject_kind, subject_id, subject_label,
         data_qty, price, expires_at
       ) VALUES ($1, $2, 'npc', 'cafe', 'Cafe', 1, 10, now() + interval '1 day')`,
      [plain.id, packet.rows[0]?.id],
    );

    const watcher = await makePlayer("w", stamp);
    ids.push(watcher.id);
    await addToPersonList(watcher.id, "friends", plain.nick);
    await openConversationWithNick(watcher.id, plain.nick);

    const closed = await deleteOwnAccount(
      plain.id,
      "smoketest-password",
      ACCOUNT_DELETE_CONFIRM_PHRASE,
    );
    assert(closed.publicName === "deleted" || closed.publicName.startsWith("deleted"), "name is deleted");
    assert(
      (await getProfileByNick(closed.publicName)) == null,
      "closed nick is hidden from public profile lookup",
    );
    assert(
      (await getProfileByNick(plain.nick)) == null,
      "old nick is gone from public profile lookup",
    );
    const searchHits = await searchPublicProfiles("deleted");
    assert(
      !searchHits.some((hit) => hit.nick === closed.publicName),
      "closed nick is hidden from UserFaces search",
    );
    const friends = await listPersonList(watcher.id, "friends");
    assert(
      !friends.some((hit) => hit.id === plain.id),
      "closed account is hidden from friends list",
    );
    const chats = await listConversations(watcher.id);
    assert(
      !chats.some((chat) => chat.peerAccountId === plain.id),
      "closed account is hidden from chat list",
    );

    const row = await pool.query<{
      email: string | null;
      anonymized_at: Date | null;
      nick: string;
      bio: string;
      avatar_id: string | null;
      money: string;
    }>(
      `SELECT a.email, a.anonymized_at, p.nick, p.bio, p.avatar_id, ps.money::text
       FROM accounts a
       JOIN userfaces_profiles p ON p.account_id = a.id
       JOIN player_state ps ON ps.account_id = a.id
       WHERE a.id = $1`,
      [plain.id],
    );
    assert(row.rows[0]?.email == null, "email removed");
    assert(row.rows[0]?.anonymized_at != null, "closed timestamp set");
    assert(row.rows[0]?.nick === closed.publicName, "profile nick matches");
    assert(row.rows[0]?.bio === "", "bio cleared");
    assert(row.rows[0]?.avatar_id == null, "avatar cleared");
    assert(Number(row.rows[0]?.money) >= 500, "wallet stays, bounty escrow returns");

    const sessions = await pool.query(
      `SELECT 1 FROM sessions WHERE account_id = $1`,
      [plain.id],
    );
    assert(sessions.rows.length === 0, "sessions removed");

    const listing = await pool.query<{ status: string }>(
      `SELECT status FROM market_listings WHERE seller_account_id = $1`,
      [plain.id],
    );
    assert(listing.rows[0]?.status === "cancelled", "listing cancelled");

    const bounty = await pool.query<{ status: string }>(
      `SELECT status FROM market_bounties WHERE poster_account_id = $1`,
      [plain.id],
    );
    assert(bounty.rows[0]?.status === "cancelled", "bounty cancelled");

    const hack = await pool.query<{ status: string }>(
      `SELECT status FROM hack_jobs WHERE attacker_id = $1 AND agent_id IS NULL`,
      [plain.id],
    );
    assert(hack.rows[0]?.status === "cancelled", "running hack cancelled");

    const agent = await pool.query<{ status: string }>(
      `SELECT status FROM ai_agents WHERE account_id = $1`,
      [plain.id],
    );
    assert(agent.rows[0]?.status === "idle", "agent stopped");

    const audit = await pool.query<{ detail: { anonymized?: boolean } }>(
      `SELECT detail FROM admin_audit_log
       WHERE target_account_id = $1 AND action = 'delete_account'`,
      [plain.id],
    );
    assert(audit.rows[0]?.detail.anonymized === true, "audit records anonymize");
    assert(
      !JSON.stringify(audit.rows[0]?.detail).includes(plain.email),
      "audit does not keep the email",
    );

    const boss = await makePlayer("b", stamp);
    const worker = await makePlayer("c", stamp);
    const alone = await makePlayer("d", stamp);
    ids.push(boss.id, worker.id, alone.id);

    const company = await pool.query<{ id: string }>(
      `INSERT INTO player_companies (
         owner_account_id, name, hq_nation_id, sector_id, cash
       ) VALUES ($1, $2, 'golia', 'software', 1000)
       RETURNING id`,
      [boss.id, `Co${stamp}`],
    );
    const companyId = company.rows[0]!.id;
    await pool.query(
      `INSERT INTO company_employees (company_id, account_id, is_founder, joined_at)
       VALUES ($1, $2, TRUE, now() - interval '2 days'),
              ($1, $3, FALSE, now() - interval '1 day')`,
      [companyId, boss.id, worker.id],
    );
    await anonymizeAccount({
      accountId: boss.id,
      actorAccountId: null,
      actorLabel: "cli",
    });
    const owner = await pool.query<{ owner_account_id: string }>(
      `SELECT owner_account_id FROM player_companies WHERE id = $1`,
      [companyId],
    );
    assert(owner.rows[0]?.owner_account_id === worker.id, "oldest coworker owns the company");
    const bossJob = await pool.query(
      `SELECT 1 FROM company_employees WHERE account_id = $1`,
      [boss.id],
    );
    assert(bossJob.rows.length === 0, "founder left the roster");
    const heirFlag = await pool.query<{ is_founder: boolean }>(
      `SELECT is_founder FROM company_employees WHERE account_id = $1`,
      [worker.id],
    );
    assert(heirFlag.rows[0]?.is_founder === true, "coworker is the founder");

    const solo = await pool.query<{ id: string }>(
      `INSERT INTO player_companies (
         owner_account_id, name, hq_nation_id, sector_id, cash
       ) VALUES ($1, $2, 'golia', 'software', 800)
       RETURNING id`,
      [alone.id, `Solo${stamp}`],
    );
    await pool.query(
      `INSERT INTO company_employees (company_id, account_id, is_founder)
       VALUES ($1, $2, TRUE)`,
      [solo.rows[0]!.id, alone.id],
    );
    await anonymizeAccount({
      accountId: alone.id,
      actorAccountId: null,
      actorLabel: "cli",
    });
    const soloLeft = await pool.query(
      `SELECT 1 FROM player_companies WHERE id = $1`,
      [solo.rows[0]!.id],
    );
    assert(soloLeft.rows.length === 0, "solo company is closed");

    const leader = await makePlayer("e", stamp);
    const member = await makePlayer("f", stamp);
    const locked = await makePlayer("g", stamp);
    ids.push(leader.id, member.id, locked.id);
    const syn = await pool.query<{ id: string }>(
      `INSERT INTO syndicates (name, name_lower, leader_account_id)
       VALUES ($1, lower($1), $2)
       RETURNING id`,
      [`Syn${stamp}`, leader.id],
    );
    const syndicateId = syn.rows[0]!.id;
    await pool.query(
      `INSERT INTO syndicate_members (syndicate_id, account_id, role, joined_at, last_seen_at)
       VALUES ($1, $2, 'leader', now() - interval '2 days', now()),
              ($1, $3, 'member', now() - interval '1 day', now())`,
      [syndicateId, leader.id, member.id],
    );
    await anonymizeAccount({
      accountId: leader.id,
      actorAccountId: null,
      actorLabel: "cli",
    });
    const newLeader = await pool.query<{ leader_account_id: string; status: string }>(
      `SELECT leader_account_id, status FROM syndicates WHERE id = $1`,
      [syndicateId],
    );
    assert(newLeader.rows[0]?.status === "active", "syndicate stays active");
    assert(newLeader.rows[0]?.leader_account_id === member.id, "member becomes leader");
    const leaderGone = await pool.query(
      `SELECT 1 FROM syndicate_members WHERE account_id = $1`,
      [leader.id],
    );
    assert(leaderGone.rows.length === 0, "old leader left");

    const syn2 = await pool.query<{ id: string }>(
      `INSERT INTO syndicates (name, name_lower, leader_account_id)
       VALUES ($1, lower($1), $2)
       RETURNING id`,
      [`Prep${stamp}`, locked.id],
    );
    await pool.query(
      `INSERT INTO syndicate_members (syndicate_id, account_id, role)
       VALUES ($1, $2, 'leader')`,
      [syn2.rows[0]!.id, locked.id],
    );
    await pool.query(
      `INSERT INTO syndicate_group_attacks (
         syndicate_id, created_by_account_id, target_kind, target_id, target_label,
         hack_type, status, slot_capacity
       ) VALUES ($1, $2, 'company', 'x', 'X', 'steal_data', 'preparing', 3)`,
      [syn2.rows[0]!.id, locked.id],
    );
    let waiting: unknown;
    try {
      await anonymizeAccount({
        accountId: locked.id,
        actorAccountId: null,
        actorLabel: "cli",
      });
    } catch (err) {
      waiting = err;
    }
    assert(statusOf(waiting) === 409, "preparation makes deletion wait");
    assert(
      waiting instanceof Error && waiting.message.includes("preparation"),
      "wait message names preparation",
    );
    const lockedEmail = await pool.query<{ email: string | null }>(
      `SELECT email FROM accounts WHERE id = $1`,
      [locked.id],
    );
    assert(lockedEmail.rows[0]?.email === locked.email, "waiting close does not wipe email");

    console.log("SMOKE OK account-anonymize");
  } finally {
    await pool.query(`DELETE FROM syndicate_group_attacks WHERE created_by_account_id = ANY($1::uuid[])`, [ids]);
    await pool.query(`DELETE FROM syndicates WHERE leader_account_id = ANY($1::uuid[]) OR id IN (
      SELECT syndicate_id FROM syndicate_members WHERE account_id = ANY($1::uuid[])
    )`, [ids]);
    await pool.query(`DELETE FROM player_companies WHERE owner_account_id = ANY($1::uuid[])`, [ids]);
    await pool.query(`DELETE FROM accounts WHERE id = ANY($1::uuid[])`, [ids]);
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

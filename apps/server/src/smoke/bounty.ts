/**
 * Local smoke for BigBlackMarket data bounties (post / fill / cancel).
 */
import "dotenv/config";
import {
  BIG_BLACK_MARKET_PRICE,
  H4CK_PRICE,
  MARKET_LISTING_TTL_DAYS,
  bigBlackMarketBuyerTotal,
  bigBlackMarketSellerPayout,
} from "@h4ck/shared";
import { hashPassword } from "../auth/crypto.js";
import { pool } from "../db/pool.js";
import {
  cancelMarketBounty,
  createMarketBounty,
  fillMarketBounty,
  listActiveBounties,
} from "../economy/bounty.js";
import { getMarketStatus } from "../economy/market.js";
import { installStoreApp } from "../economy/store.js";
import { markGamberoTutorialDone } from "./gamberoUnlock.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function fund(accountId: string, money: number): Promise<void> {
  await pool.query(`UPDATE player_state SET money = $2 WHERE account_id = $1`, [
    accountId,
    money,
  ]);
}

async function moneyOf(accountId: string): Promise<number> {
  const { rows } = await pool.query<{ money: string }>(
    `SELECT money::text FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  return Number(rows[0]?.money ?? 0);
}

async function makeAccount(tag: string): Promise<string> {
  const stamp = `${Date.now()}`.slice(-8);
  const email = `smoke-bounty-${tag}-${stamp}@example.com`;
  const passwordHash = await hashPassword("smoketest-password");
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash)
     VALUES ($1, $2)
     RETURNING id`,
    [email, passwordHash],
  );
  const accountId = rows[0]!.id;
  await pool.query(`INSERT INTO player_state (account_id) VALUES ($1)`, [
    accountId,
  ]);
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0)`,
    [accountId],
  );
  const nick = `By${tag}${stamp}`.slice(0, 24);
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
     VALUES ($1, $2, $3, '')`,
    [accountId, nick, nick.toLowerCase()],
  );
  await markGamberoTutorialDone(accountId);
  return accountId;
}

async function seedSubjectPacket(
  accountId: string,
  subjectKind: "player" | "company" | "state",
  subjectId: string,
  subjectLabel: string,
  qty: number,
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO data_packets (
       owner_account_id, subject_kind, subject_id, subject_label,
       qty, source, usable_for_scam_sale, still_occupies_memory
     ) VALUES ($1, $2, $3, $4, $5, 'steal', TRUE, TRUE)
     RETURNING id`,
    [accountId, subjectKind, subjectId, subjectLabel, qty],
  );
  await pool.query(
    `UPDATE player_state
     SET memory_used = memory_used + $2,
         memory_cap = GREATEST(memory_cap, memory_used + $2 + 10),
         has_server = TRUE
     WHERE account_id = $1`,
    [accountId, qty],
  );
  return rows[0]!.id;
}

async function main() {
  const posterId = await makeAccount("P");
  const fillerId = await makeAccount("F");
  const victimId = await makeAccount("V");

  await fund(posterId, BIG_BLACK_MARKET_PRICE + 50_000);
  await fund(fillerId, BIG_BLACK_MARKET_PRICE + H4CK_PRICE);
  await installStoreApp(posterId, "bigblackmarket");
  await installStoreApp(fillerId, "bigblackmarket");

  const status = await getMarketStatus(posterId);
  assert(status.installed, "poster has BigBlackMarket");
  assert(Array.isArray(status.bounties), "status includes bounties");
  assert(status.listingTtlDays === MARKET_LISTING_TTL_DAYS, "shared TTL");

  const price = 2000;
  const qty = 10;
  const escrow = bigBlackMarketBuyerTotal(price);
  const moneyBefore = await moneyOf(posterId);

  const bounty = await createMarketBounty(
    posterId,
    "player",
    victimId,
    qty,
    price,
  );
  assert(bounty.dataQty === qty, "qty stored");
  assert(bounty.price === price, "price stored");
  assert(bounty.mine === true, "mine for poster");
  assert(bounty.subjectKind === "player", "player subject");
  assert(bounty.subjectId === victimId, "subject id resolved");

  const moneyAfterPost = await moneyOf(posterId);
  assert(
    moneyAfterPost === moneyBefore - escrow,
    `escrow deducted ${moneyBefore} → ${moneyAfterPost}, expected −${escrow}`,
  );

  const board = await listActiveBounties(fillerId);
  assert(
    board.some((b) => b.id === bounty.id),
    "bounty visible to filler",
  );

  // Cannot fill without data
  let blocked = false;
  try {
    await fillMarketBounty(fillerId, bounty.id);
  } catch (err) {
    blocked =
      err instanceof Error &&
      "code" in err &&
      (err as { code: string }).code === "INSUFFICIENT_DATA";
  }
  assert(blocked, "fill blocked without data");

  // Cannot fill own bounty
  await seedSubjectPacket(posterId, "player", victimId, "Victim", qty);
  let ownBlocked = false;
  try {
    await fillMarketBounty(posterId, bounty.id);
  } catch (err) {
    ownBlocked = err instanceof Error && /own bounty/i.test(err.message);
  }
  assert(ownBlocked, "cannot fill own bounty");

  await seedSubjectPacket(fillerId, "player", victimId, "Victim", qty);
  const fillerBefore = await moneyOf(fillerId);
  const fill = await fillMarketBounty(fillerId, bounty.id);
  assert(fill.qty === qty, "filled qty");
  assert(
    fill.paid === bigBlackMarketSellerPayout(price),
    "seller payout matches fee helper",
  );
  const fillerAfter = await moneyOf(fillerId);
  assert(
    fillerAfter === fillerBefore + bigBlackMarketSellerPayout(price),
    "filler credited",
  );

  const { rows: posterPackets } = await pool.query<{ qty: number }>(
    `SELECT qty FROM data_packets
     WHERE owner_account_id = $1
       AND subject_kind = 'player'
       AND subject_id = $2
       AND still_occupies_memory = TRUE`,
    [posterId, victimId],
  );
  const posterQty = posterPackets.reduce((s, r) => s + r.qty, 0);
  assert(posterQty >= qty, "poster received filled data");

  const gone = await listActiveBounties(posterId);
  assert(!gone.some((b) => b.id === bounty.id), "filled bounty leaves board");

  // Cancel path refunds escrow
  const bounty2 = await createMarketBounty(
    posterId,
    "player",
    victimId,
    5,
    500,
  );
  const beforeCancel = await moneyOf(posterId);
  await cancelMarketBounty(posterId, bounty2.id);
  const afterCancel = await moneyOf(posterId);
  assert(
    afterCancel === beforeCancel + bigBlackMarketBuyerTotal(500),
    "cancel refunds escrow",
  );

  // Nation bounty resolve
  const { rows: nations } = await pool.query<{ id: string; label: string }>(
    `SELECT id, label FROM world_targets WHERE kind = 'state' LIMIT 1`,
  );
  assert(nations[0], "seed nation exists");
  const nationBounty = await createMarketBounty(
    posterId,
    "state",
    nations[0]!.id,
    3,
    300,
  );
  assert(nationBounty.subjectKind === "state", "nation kind");
  assert(nationBounty.subjectLabel === nations[0]!.label, "nation label");
  await cancelMarketBounty(posterId, nationBounty.id);

  console.log(
    JSON.stringify({
      ok: true,
      smoke: "bounty",
      escrow,
      payout: bigBlackMarketSellerPayout(price),
      ttlDays: MARKET_LISTING_TTL_DAYS,
    }),
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });

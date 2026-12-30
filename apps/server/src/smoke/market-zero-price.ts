/**
 * Smoke for the BigBlackMarket minimum listing price: 0 is refused for data,
 * cards and viruses, older listings at 0 return to the seller, and Bounties
 * still accept 0.
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import {
  AMARKET_SERIES,
  MARKET_LISTING_MIN_PRICE,
  bigBlackMarketBuyerTotal,
  bigBlackMarketSellerPayout,
} from "@h4ck/shared";
import { hashPassword } from "../auth/crypto.js";
import { getGlobalClock } from "../clock.js";
import { pool } from "../db/pool.js";
import {
  buyAmarketListing,
  cancelAmarketBounty,
  createAmarketBounty,
  createAmarketListing,
  expireDueAmarketBounties,
  fillAmarketBounty,
} from "../economy/amarket.js";
import {
  cancelMarketBounty,
  createMarketBounty,
  expireDueBounties,
  fillMarketBounty,
} from "../economy/bounty.js";
import { attemptBuyData } from "../economy/hooks.js";
import {
  createMarketListing,
  createMarketListingFromSubject,
} from "../economy/market.js";
import { listVirusOnMarket } from "../economy/virus.js";
import {
  cancelMarketVirusBounty,
  createMarketVirusBounty,
  expireDueVirusBounties,
  fillMarketVirusBounty,
} from "../economy/virusBounty.js";
import { upsertMyProfile } from "../social/profile.js";
import { markGamberoTutorialDone } from "./gamberoUnlock.js";

const accounts: string[] = [];
const stamp = Date.now().toString(36).slice(-6);
const card = AMARKET_SERIES[0]!.cards[0]!.id;
let subject = { id: "", label: "" };

async function player(money: number) {
  const nick = `Zp${stamp}${accounts.length}`;
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash) VALUES ($1, $2) RETURNING id`,
    [`${nick.toLowerCase()}@example.com`, await hashPassword("smoketest")],
  );
  const id = rows[0]!.id;
  accounts.push(id);
  await pool.query(
    `INSERT INTO player_state (account_id, has_server, memory_level, memory_cap, money)
     VALUES ($1, TRUE, 1, 1000, $2)`,
    [id, money],
  );
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0), ($1, 'bigblackmarket', 0)`,
    [id],
  );
  await upsertMyProfile(id, nick, "zero");
  await markGamberoTutorialDone(id);
  // A finished daily job keeps random mission rewards out of the balances.
  await pool.query(
    `INSERT INTO player_missions (
       account_id, kind, period_key, status, title, brief, completed_at
     ) VALUES ($1, 'daily', $2, 'completed', 'Daily mission', 'Done', now())`,
    [id, getGlobalClock().gameDayUtc],
  );
  return id;
}

async function count(sql: string, params: unknown[]) {
  const { rows } = await pool.query<{ n: string }>(sql, params);
  return Number(rows[0]!.n);
}

const money = (id: string) =>
  count(`SELECT money::text AS n FROM player_state WHERE account_id = $1`, [
    id,
  ]);

const cards = (id: string) =>
  count(
    `SELECT COALESCE(SUM(qty), 0)::text AS n FROM amarket_holdings
     WHERE account_id = $1 AND card_id = $2`,
    [id, card],
  );

const data = (id: string) =>
  count(
    `SELECT COALESCE(SUM(qty), 0)::text AS n FROM data_packets
     WHERE owner_account_id = $1 AND still_occupies_memory = TRUE`,
    [id],
  );

const infections = (id: string) =>
  count(
    `SELECT COUNT(*)::text AS n FROM virus_infections WHERE victim_account_id = $1`,
    [id],
  );

async function virus(id: string) {
  const { rows } = await pool.query<{
    owner_account_id: string;
    status: string;
  }>(`SELECT owner_account_id, status FROM viruses WHERE id = $1`, [id]);
  return rows[0]!;
}

async function giveCard(id: string, qty = 1) {
  await pool.query(
    `INSERT INTO amarket_holdings (account_id, card_id, qty, listed_qty)
     VALUES ($1, $2, $3, 0)
     ON CONFLICT (account_id, card_id)
     DO UPDATE SET qty = amarket_holdings.qty + $3`,
    [id, card, qty],
  );
}

async function giveInfectedCard(id: string) {
  await giveCard(id);
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO infected_card_groups (
       account_id, card_id, qty, creator_account_id,
       camouflager_account_id, virus_type
     ) VALUES ($1, $2, 1, $1, $1, 'slow_hack') RETURNING id`,
    [id, card],
  );
  return rows[0]!.id;
}

async function giveData(id: string, qty: number) {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO data_packets (
       owner_account_id, subject_kind, subject_id, subject_label,
       qty, source, usable_for_scam_sale, still_occupies_memory
     ) VALUES ($1, 'company', $2, $3, $4, 'steal', TRUE, TRUE)
     RETURNING id`,
    [id, subject.id, subject.label, qty],
  );
  await pool.query(
    `UPDATE player_state SET memory_used = memory_used + $2 WHERE account_id = $1`,
    [id, qty],
  );
  return rows[0]!.id;
}

async function giveVirus(id: string, type = "data_siphon") {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO viruses (creator_account_id, owner_account_id, virus_type, status)
     VALUES ($1, $1, $2, 'ready') RETURNING id`,
    [id, type],
  );
  return rows[0]!.id;
}

async function expire(table: string, id: string) {
  await pool.query(
    `UPDATE ${table} SET expires_at = now() - interval '1 minute' WHERE id = $1`,
    [id],
  );
}

async function bountyStatus(table: string, id: string) {
  const { rows } = await pool.query<{ status: string }>(
    `SELECT status FROM ${table} WHERE id = $1`,
    [id],
  );
  return rows[0]!.status;
}

async function main() {
  subject = (
    await pool.query<{ id: string; label: string }>(
      `SELECT id, label FROM world_targets WHERE kind = 'company' ORDER BY id LIMIT 1`,
    )
  ).rows[0]!;
  const seller = await player(1000);
  // An empty wallet is enough to post a Bounty at 0.
  const buyer = await player(0);

  const tooLow = { statusCode: 400, message: /whole number of 1 or more/ };
  assert.equal(MARKET_LISTING_MIN_PRICE, 1);

  await giveCard(seller, 4);
  const group = await giveInfectedCard(seller);
  const packet = await giveData(seller, 10);
  const virusId = await giveVirus(seller, "slow_hack");
  const listed = () =>
    count(
      `SELECT listed_qty::text AS n FROM amarket_holdings
       WHERE account_id = $1 AND card_id = $2`,
      [seller, card],
    );

  // New listings below the minimum are refused and reserve nothing.
  for (const price of [0, -1, 0.5]) {
    await assert.rejects(createAmarketListing(seller, card, 1, price), tooLow);
    await assert.rejects(
      createAmarketListing(seller, card, 1, price, group),
      tooLow,
    );
    await assert.rejects(createMarketListing(seller, packet, price), tooLow);
    await assert.rejects(
      createMarketListing(seller, packet, price, 2),
      tooLow,
    );
    await assert.rejects(
      createMarketListingFromSubject(seller, "company", subject.id, 2, price),
      tooLow,
    );
    await assert.rejects(listVirusOnMarket(seller, virusId, price), tooLow);
  }
  assert.equal(await listed(), 0);
  assert.equal((await virus(virusId)).status, "ready");

  // Listings opened at 0 before the minimum existed.
  const oldCard = await createAmarketListing(seller, card, 1, 1);
  const oldCards = await createAmarketListing(seller, card, 2, 1);
  const oldBait = await createAmarketListing(seller, card, 1, 1, group);
  const keptCard = await createAmarketListing(seller, card, 1, 1);
  const oldData = await createMarketListing(seller, packet, 1);
  const keptData = await createMarketListing(
    seller,
    await giveData(seller, 3),
    1,
  );
  const keptVirus = await giveVirus(seller);
  await listVirusOnMarket(seller, virusId, 1);
  await listVirusOnMarket(seller, keptVirus, 1);
  const oldBounty = await createAmarketBounty(buyer, card, 1, 0);
  const oldCardIds = [oldCard.id, oldCards.id, oldBait.id];
  await pool.query(
    `UPDATE amarket_card_listings SET price = 0 WHERE id = ANY($1::uuid[])`,
    [oldCardIds],
  );
  await pool.query(`UPDATE market_listings SET price = 0 WHERE id = $1`, [
    oldData.id,
  ]);
  await pool.query(`UPDATE viruses SET listing_price = 0 WHERE id = $1`, [
    virusId,
  ]);

  const withdraw = readFileSync(
    new URL(
      "../db/migrations/109_withdraw_zero_price_listings.sql",
      import.meta.url,
    ),
    "utf8",
  );
  // The second run proves that nothing is released twice.
  for (let run = 0; run < 2; run++) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(withdraw);
      await client.query("COMMIT");
    } finally {
      client.release();
    }
  }
  for (const id of oldCardIds) {
    assert.equal(await bountyStatus("amarket_card_listings", id), "cancelled");
    await assert.rejects(buyAmarketListing(buyer, id));
  }
  assert.equal(await cards(seller), 5);
  assert.equal(await listed(), 1);
  assert.equal(
    await count(
      `SELECT COUNT(*)::text AS n FROM infected_card_groups
       WHERE id = $1 AND account_id = $2 AND listing_id IS NULL`,
      [group, seller],
    ),
    1,
    "infected card returns with its virus",
  );
  assert.equal(await bountyStatus("market_listings", oldData.id), "cancelled");
  await assert.rejects(attemptBuyData(buyer, { listingId: oldData.id }));
  assert.equal(await data(seller), 13);
  assert.deepEqual(await virus(virusId), {
    owner_account_id: seller,
    status: "ready",
  });
  assert.equal(
    await bountyStatus("amarket_card_listings", keptCard.id),
    "active",
  );
  assert.equal(await bountyStatus("market_listings", keptData.id), "active");
  assert.equal((await virus(keptVirus)).status, "listed_market");
  assert.equal(
    await bountyStatus("amarket_card_bounties", oldBounty.id),
    "active",
  );
  await cancelAmarketBounty(buyer, oldBounty.id);

  // Bounties: fill, cancel and expire.
  const flows = [
    {
      table: "amarket_card_bounties",
      post: () => createAmarketBounty(buyer, card, 1, 0),
      fill: (id: string) => fillAmarketBounty(seller, id),
      cancel: (id: string) => cancelAmarketBounty(buyer, id),
      expire: () => expireDueAmarketBounties(),
    },
    {
      table: "market_bounties",
      post: () => createMarketBounty(buyer, "company", subject.id, 3, 0),
      fill: (id: string) => fillMarketBounty(seller, id),
      cancel: (id: string) => cancelMarketBounty(buyer, id),
      expire: () => expireDueBounties(),
    },
    {
      table: "market_virus_bounties",
      post: () => createMarketVirusBounty(buyer, "data_siphon", 1, 0),
      fill: (id: string) => fillMarketVirusBounty(seller, id),
      cancel: (id: string) => cancelMarketVirusBounty(buyer, id),
      expire: () => expireDueVirusBounties(),
    },
  ];
  const bountyVirus = await giveVirus(seller);
  for (const flow of flows) {
    const filled = await flow.post();
    await flow.fill(filled.id);
    assert.equal(await bountyStatus(flow.table, filled.id), "filled");
    const cancelled = await flow.post();
    await flow.cancel(cancelled.id);
    assert.equal(await bountyStatus(flow.table, cancelled.id), "cancelled");
    const expired = await flow.post();
    await expire(flow.table, expired.id);
    await flow.expire();
    assert.equal(await bountyStatus(flow.table, expired.id), "expired");
  }
  assert.equal(await cards(buyer), 1);
  assert.equal(await data(buyer), 3);
  assert.equal((await virus(bountyVirus)).owner_account_id, buyer);

  assert.equal(await money(buyer), 0);
  assert.equal(await money(seller), 1000);
  assert.equal(
    await count(
      `SELECT COUNT(*)::text AS n FROM money_ledger
       WHERE account_id = ANY($1::uuid[])`,
      [accounts],
    ),
    0,
    "no ledger rows",
  );

  // Returned items can be listed again at the minimum and sold.
  const payer = await player(1000);
  const paidCard = await createAmarketListing(seller, card, 1, 1, group);
  await assert.rejects(buyAmarketListing(buyer, paidCard.id));
  await buyAmarketListing(payer, paidCard.id);
  assert.equal(await infections(payer), 1);
  const paidData = await createMarketListing(seller, packet, 1);
  await attemptBuyData(payer, { listingId: paidData.id });
  assert.equal(await data(payer), 7);
  await listVirusOnMarket(seller, virusId, 1);
  await assert.rejects(attemptBuyData(buyer, { listingId: virusId }));
  await attemptBuyData(payer, { listingId: virusId });
  assert.equal((await virus(virusId)).owner_account_id, payer);
  assert.equal(await money(payer), 1000 - 3 * bigBlackMarketBuyerTotal(1));
  assert.equal(await money(seller), 1000 + 3 * bigBlackMarketSellerPayout(1));
}

let failed = false;
try {
  await main();
  console.log("SMOKE OK: BigBlackMarket minimum listing price and Bounties at price 0");
} catch (err) {
  failed = true;
  console.error(err);
} finally {
  await pool.query(`DELETE FROM accounts WHERE id = ANY($1::uuid[])`, [
    accounts,
  ]);
  await pool.end();
}
process.exit(failed ? 1 : 0);

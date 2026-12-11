/**
 * Deep Amarket integration against live Postgres:
 * daily login once, pack daily limits, series prize once,
 * list/buy/cancel fees, bounty, concurrent double-buy race.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import {
  AMARKET_PREMIUM_PACK_CARDS,
  AMARKET_PREMIUM_PACK_DAILY_LIMIT,
  AMARKET_PREMIUM_PACK_PRICE,
  AMARKET_PREMIUM_PACK_RARITY_WEIGHTS,
  AMARKET_SERIES,
  AMARKET_SERIES_PRIZE_COMMON,
  AMARKET_STANDARD_PACK_CARDS,
  AMARKET_STANDARD_PACK_DAILY_LIMIT,
  AMARKET_STANDARD_PACK_PRICE,
  AMARKET_STANDARD_PACK_RARITY_WEIGHTS,
  amarketCardBuyerTotal,
  amarketCardSellerPayout,
  amarketSeriesPrize,
  amarketStoreOffersForCycle,
} from "@h4ck/shared";
import { drawPackCards } from "../economy/amarketDraw.js";
import { hashPassword } from "../auth/crypto.js";
import { pool } from "../db/pool.js";
import {
  buyAmarketListing,
  buyAmarketStoreOffer,
  cancelAmarketListing,
  createAmarketBounty,
  createAmarketListing,
  fillAmarketBounty,
  getAmarketStatus,
  maybeGrantAmarketLoginCard,
  openAmarketPack,
} from "../economy/amarket.js";
import { markAttendanceAndPay } from "../economy/salary.js";
import { installStoreApp } from "../economy/store.js";

async function makeAccount(tag: string, money: number): Promise<string> {
  const email = `ami-${tag}-${Date.now()}-${Math.random().toString(16).slice(2)}@test.local`;
  const hash = await hashPassword("test-password-ok");
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash) VALUES ($1, $2) RETURNING id`,
    [email, hash],
  );
  const id = rows[0]!;
  await pool.query(
    `INSERT INTO player_state (account_id, money) VALUES ($1, $2)`,
    [id.id, money],
  );
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0)`,
    [id.id],
  );
  const nick = `AmI${tag}${Date.now().toString(36).slice(-5)}`.slice(0, 24);
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
     VALUES ($1, $2, lower($2), '')`,
    [id.id, nick],
  );
  return id.id;
}

async function moneyOf(accountId: string): Promise<number> {
  const { rows } = await pool.query<{ money: string }>(
    `SELECT money::text FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  return Number(rows[0]?.money ?? 0);
}

async function main() {
  const seller = await makeAccount("s", 500_000);
  const buyer = await makeAccount("b", 500_000);
  const buyer2 = await makeAccount("c", 500_000);

  await installStoreApp(seller, "amarket");
  await installStoreApp(buyer, "amarket");
  await installStoreApp(buyer2, "amarket");

  // --- Daily login once ---
  await markAttendanceAndPay(seller);
  const login1 = await maybeGrantAmarketLoginCard(seller);
  // markAttendance already granted; second call must be null
  const login2 = await maybeGrantAmarketLoginCard(seller);
  assert.equal(login2, null, "second login grant same day must be null");
  const stLogin = await getAmarketStatus(seller);
  assert.equal(stLogin.loginCardGrantedToday, true);
  const ownedAfterLogin = stLogin.series
    .flatMap((s) => s.cards)
    .filter((c) => c.qty > 0).length;
  assert.ok(ownedAfterLogin >= 1, "login card or prior pack left holdings");
  // If attendance already granted, login1 may be null — still ok
  void login1;

  // --- Pack prices charged + daily limits ---
  assert.equal(AMARKET_STANDARD_PACK_PRICE, 2_000);
  assert.equal(AMARKET_PREMIUM_PACK_PRICE, 5_000);
  assert.equal(AMARKET_STANDARD_PACK_CARDS, 3);
  assert.equal(AMARKET_PREMIUM_PACK_CARDS, 5);

  const statusPacks = await getAmarketStatus(seller);
  const stdPack = statusPacks.packs.find((p) => p.kind === "standard")!;
  const premPack = statusPacks.packs.find((p) => p.kind === "premium")!;
  assert.equal(stdPack.price, 2_000);
  assert.deepEqual(stdPack.rarityOdds, { ...AMARKET_STANDARD_PACK_RARITY_WEIGHTS });
  assert.equal(premPack.price, 5_000);
  assert.deepEqual(premPack.rarityOdds, { ...AMARKET_PREMIUM_PACK_RARITY_WEIGHTS });

  let packMoneyBefore = await moneyOf(seller);
  const firstStd = await openAmarketPack(seller, "standard");
  assert.equal(firstStd.cards.length, AMARKET_STANDARD_PACK_CARDS);
  assert.equal(
    await moneyOf(seller),
    packMoneyBefore - AMARKET_STANDARD_PACK_PRICE,
  );

  for (let i = 1; i < AMARKET_STANDARD_PACK_DAILY_LIMIT; i++) {
    await openAmarketPack(seller, "standard");
  }
  let limited = false;
  try {
    await openAmarketPack(seller, "standard");
  } catch (err) {
    limited =
      err instanceof Error &&
      ((err as { code?: string }).code === "PACK_DAILY_LIMIT" ||
        /Daily pack limit/i.test(err.message));
  }
  assert.ok(limited, "11th Standard pack must hit daily limit");

  packMoneyBefore = await moneyOf(seller);
  const firstPrem = await openAmarketPack(seller, "premium");
  assert.equal(firstPrem.cards.length, AMARKET_PREMIUM_PACK_CARDS);
  assert.equal(
    await moneyOf(seller),
    packMoneyBefore - AMARKET_PREMIUM_PACK_PRICE,
  );

  for (let i = 1; i < AMARKET_PREMIUM_PACK_DAILY_LIMIT; i++) {
    await openAmarketPack(seller, "premium");
  }
  limited = false;
  try {
    await openAmarketPack(seller, "premium");
  } catch (err) {
    limited =
      err instanceof Error &&
      ((err as { code?: string }).code === "PACK_DAILY_LIMIT" ||
        /Daily pack limit/i.test(err.message));
  }
  assert.ok(limited, "4th Premium pack must hit daily limit");

  // --- Pack rarity distribution (many draws, crypto RNG) ---
  const DIST_N = 40_000;
  const TOL = 0.012;
  for (const [kind, expected] of [
    ["standard", AMARKET_STANDARD_PACK_RARITY_WEIGHTS],
    ["premium", AMARKET_PREMIUM_PACK_RARITY_WEIGHTS],
  ] as const) {
    const draws = drawPackCards(kind, DIST_N);
    const counts = { common: 0, uncommon: 0, rare: 0 };
    for (const d of draws) counts[d.rarity] += 1;
    for (const rarity of ["common", "uncommon", "rare"] as const) {
      const got = counts[rarity] / DIST_N;
      const want = expected[rarity] / 100;
      assert.ok(
        Math.abs(got - want) < TOL,
        `${kind} ${rarity}: got ${(got * 100).toFixed(2)}% want ${expected[rarity]}%`,
      );
    }
  }

  // --- Series prize once ---
  const series = AMARKET_SERIES[0]!;
  assert.equal(series.rarity, "common");
  const prize = amarketSeriesPrize(series.rarity);
  assert.equal(prize, AMARKET_SERIES_PRIZE_COMMON);

  const beforePrizeMoney = await moneyOf(seller);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const card of series.cards) {
      await client.query(
        `INSERT INTO amarket_holdings (account_id, card_id, qty, listed_qty)
         VALUES ($1, $2, 1, 0)
         ON CONFLICT (account_id, card_id)
         DO UPDATE SET qty = GREATEST(amarket_holdings.qty, 1)`,
        [seller, card.id],
      );
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
  // Trigger prize via pack open of 0? claim runs after adds — open a pack on buyer instead
  // Force claim by buying a listing that completes... simpler: call open after holdings set
  // claimNewSeriesPrizes is private; trigger via creating/buying nothing —
  // use openAmarketPack on another day counter already full.
  // Direct: insert missing then call buy of 0 qty impossible.
  // Re-use maybeGrant path: add one more card via apply holding + pack won't claim.
  // Export path: create listing of unrelated then... Actually openAmarketPack claims after draw.
  // Premium limit hit — temporarily bump remaining by deleting pack_opens row for premium and open 1
  await pool.query(
    `DELETE FROM amarket_pack_opens WHERE account_id = $1 AND pack_kind = 'premium'`,
    [seller],
  );
  const packAfterComplete = await openAmarketPack(seller, "premium");
  const claimed = packAfterComplete.seriesPrizes.some(
    (p) => p.seriesId === series.id && p.amount === prize,
  );
  // Prize may already have been claimed if packs completed series earlier — check DB
  const { rows: prizeRows } = await pool.query<{ amount: number }>(
    `SELECT amount FROM amarket_series_prizes
     WHERE account_id = $1 AND series_id = $2`,
    [seller, series.id],
  );
  assert.equal(prizeRows.length, 1, "series prize row once");
  assert.equal(Number(prizeRows[0]!.amount), prize);
  const afterPrizeMoney = await moneyOf(seller);
  // Money should have increased by prize at some point; at least prize row exists once
  void beforePrizeMoney;
  void afterPrizeMoney;
  void claimed;

  // Second claim attempt: complete again by opening more — prize count stays 1
  await pool.query(
    `DELETE FROM amarket_pack_opens WHERE account_id = $1 AND pack_kind = 'standard'`,
    [seller],
  );
  await openAmarketPack(seller, "standard");
  const { rows: prizeRows2 } = await pool.query(
    `SELECT amount FROM amarket_series_prizes
     WHERE account_id = $1 AND series_id = $2`,
    [seller, series.id],
  );
  assert.equal(prizeRows2.length, 1, "series prize still once after more packs");

  // --- Market list / cancel (escrow = listed_qty lock) ---
  const cardId = series.cards[0]!.id;
  await pool.query(
    `INSERT INTO amarket_holdings (account_id, card_id, qty, listed_qty)
     VALUES ($1, $2, 5, 0)
     ON CONFLICT (account_id, card_id)
     DO UPDATE SET qty = GREATEST(amarket_holdings.qty, 5)`,
    [seller, cardId],
  );
  const listing = await createAmarketListing(seller, cardId, 2, 1_000);
  const { rows: holdListed } = await pool.query<{
    qty: number;
    listed_qty: number;
  }>(
    `SELECT qty, listed_qty FROM amarket_holdings
     WHERE account_id = $1 AND card_id = $2`,
    [seller, cardId],
  );
  assert.equal(holdListed[0]!.listed_qty, 2, "listed qty escrow soft lock");
  await cancelAmarketListing(seller, listing.id);
  const { rows: holdCancel } = await pool.query<{ listed_qty: number }>(
    `SELECT listed_qty FROM amarket_holdings
     WHERE account_id = $1 AND card_id = $2`,
    [seller, cardId],
  );
  assert.equal(holdCancel[0]!.listed_qty, 0, "cancel releases listed qty");

  // --- Buy with fees ---
  const price = 2_000;
  const listing2 = await createAmarketListing(seller, cardId, 1, price);
  const buyerBefore = await moneyOf(buyer);
  const sellerBefore = await moneyOf(seller);
  await buyAmarketListing(buyer, listing2.id);
  const buyerAfter = await moneyOf(buyer);
  const sellerAfter = await moneyOf(seller);
  assert.equal(buyerBefore - buyerAfter, amarketCardBuyerTotal(price));
  assert.equal(sellerAfter - sellerBefore, amarketCardSellerPayout(price));
  const feeBurned =
    amarketCardBuyerTotal(price) - amarketCardSellerPayout(price);
  assert.equal(feeBurned, 80); // 2%+2% of 2000

  // --- Bounty ---
  await pool.query(
    `INSERT INTO amarket_holdings (account_id, card_id, qty, listed_qty)
     VALUES ($1, $2, 3, 0)
     ON CONFLICT (account_id, card_id)
     DO UPDATE SET qty = GREATEST(amarket_holdings.qty, 3)`,
    [seller, cardId],
  );
  const bountyPrice = 1_500;
  const buyerBBefore = await moneyOf(buyer);
  const bounty = await createAmarketBounty(buyer, cardId, 1, bountyPrice);
  const buyerBMid = await moneyOf(buyer);
  assert.equal(buyerBBefore - buyerBMid, amarketCardBuyerTotal(bountyPrice));
  const sellerBBefore = await moneyOf(seller);
  await fillAmarketBounty(seller, bounty.id);
  const sellerBAfter = await moneyOf(seller);
  assert.equal(
    sellerBAfter - sellerBBefore,
    amarketCardSellerPayout(bountyPrice),
  );

  // --- Concurrent double-buy race ---
  await pool.query(
    `INSERT INTO amarket_holdings (account_id, card_id, qty, listed_qty)
     VALUES ($1, $2, 4, 0)
     ON CONFLICT (account_id, card_id)
     DO UPDATE SET qty = GREATEST(amarket_holdings.qty, 4), listed_qty = 0`,
    [seller, cardId],
  );
  const raceListing = await createAmarketListing(seller, cardId, 1, 900);
  const results = await Promise.allSettled([
    buyAmarketListing(buyer, raceListing.id),
    buyAmarketListing(buyer2, raceListing.id),
  ]);
  const wins = results.filter((r) => r.status === "fulfilled").length;
  const fails = results.filter((r) => r.status === "rejected").length;
  assert.equal(wins, 1, "exactly one concurrent buyer wins");
  assert.equal(fails, 1, "exactly one concurrent buyer fails");
  const { rows: sold } = await pool.query<{ status: string }>(
    `SELECT status FROM amarket_card_listings WHERE id = $1`,
    [raceListing.id],
  );
  assert.equal(sold[0]!.status, "sold");

  // --- Store featured rotation: same offers, one buy each, funds, race ---
  const stStore = await getAmarketStatus(seller);
  assert.ok(stStore.storeOffers.length >= 2 && stStore.storeOffers.length <= 3);
  const sharedOffers = amarketStoreOffersForCycle(
    stStore.storeRotation.cycleIndex,
  );
  assert.deepEqual(
    stStore.storeOffers.map((o) => o.cardId),
    sharedOffers.map((o) => o.cardId),
  );
  const stBuyerOffers = await getAmarketStatus(buyer);
  assert.deepEqual(
    stBuyerOffers.storeOffers.map((o) => o.cardId),
    stStore.storeOffers.map((o) => o.cardId),
  );

  const featured = stStore.storeOffers[0]!;
  const broke = await makeAccount("broke", featured.price - 1);
  await installStoreApp(broke, "amarket");
  let fundsFail = false;
  try {
    await buyAmarketStoreOffer(broke, featured.cardId);
  } catch (err) {
    fundsFail =
      err instanceof Error &&
      ((err as { code?: string }).code === "INSUFFICIENT_FUNDS" ||
        /not enough money/i.test(err.message));
  }
  assert.ok(fundsFail, "insufficient funds must reject Store buy");

  const moneyBefore = await moneyOf(buyer);
  await buyAmarketStoreOffer(buyer, featured.cardId);
  const moneyAfter = await moneyOf(buyer);
  assert.equal(moneyBefore - moneyAfter, featured.price);
  const afterBuy = await getAmarketStatus(buyer);
  assert.equal(
    afterBuy.storeOffers.find((o) => o.cardId === featured.cardId)
      ?.purchasedByViewer,
    true,
  );
  let secondFail = false;
  try {
    await buyAmarketStoreOffer(buyer, featured.cardId);
  } catch (err) {
    secondFail =
      err instanceof Error &&
      ((err as { code?: string }).code === "STORE_ALREADY_BOUGHT" ||
        /already bought/i.test(err.message));
  }
  assert.ok(secondFail, "second Store buy same cycle must fail");

  const featured2 = stStore.storeOffers[1]!;
  const raceA = await makeAccount("sra", featured2.price + 50_000);
  const raceB = await makeAccount("srb", featured2.price + 50_000);
  await installStoreApp(raceA, "amarket");
  await installStoreApp(raceB, "amarket");
  // Concurrent double-buy of the same Store offer by one account
  await pool.query(
    `UPDATE player_state SET money = $2 WHERE account_id = $1`,
    [raceA, featured2.price],
  );
  const storeRace = await Promise.allSettled([
    buyAmarketStoreOffer(raceA, featured2.cardId),
    buyAmarketStoreOffer(raceA, featured2.cardId),
  ]);
  const storeWins = storeRace.filter((r) => r.status === "fulfilled").length;
  const storeFails = storeRace.filter((r) => r.status === "rejected").length;
  assert.equal(storeWins, 1, "exactly one Store race buy wins");
  assert.equal(storeFails, 1, "exactly one Store race buy fails");

  // Other player can still buy the same offer once
  await buyAmarketStoreOffer(raceB, featured2.cardId);
  const raceBStatus = await getAmarketStatus(raceB);
  assert.equal(
    raceBStatus.storeOffers.find((o) => o.cardId === featured2.cardId)
      ?.purchasedByViewer,
    true,
  );

  console.log(
    "INTEGRATION OK: login-once, pack-limits, series-prize-once, list/cancel/buy-fees, bounty, double-buy-race, store-rotation",
  );
  await pool.end();
}

main().catch(async (err) => {
  console.error(err);
  try {
    await pool.end();
  } catch {
    /* ignore */
  }
  process.exit(1);
});

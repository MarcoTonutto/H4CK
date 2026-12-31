/**
 * Deep Amarket integration against live Postgres:
 * pack purchase blocked, repeatable set prizes with burn,
 * list/buy/cancel fees, bounty, concurrent double-buy race.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import {
  AMARKET_PLAY_RARITY_WEIGHTS,
  AMARKET_PREMIUM_PACK_RARITY_WEIGHTS,
  AMARKET_SERIES,
  AMARKET_SERIES_PRIZE_COMMON,
  AMARKET_SHOP_WEEK_CARD_COUNT,
  AMARKET_SHOP_WEEK_COMPONENT_COUNT,
  AMARKET_SHOP_WEEK_VIRUS_COUNT,
  AMARKET_STANDARD_PACK_CARDS,
  AMARKET_STANDARD_PACK_RARITY_WEIGHTS,
  amarketCardBuyerTotal,
  amarketCardSellerPayout,
  amarketSeriesPrize,
  amarketShopVirusPrice,
  isVirusTypeId,
} from "@h4ck/shared";
import { drawPackCards, drawPlayCard } from "../economy/amarketDraw.js";
import { hashPassword } from "../auth/crypto.js";
import { pool } from "../db/pool.js";
import {
  buyAmarketListing,
  buyAmarketStoreOffer,
  cancelAmarketListing,
  claimAmarketCompletedSeries,
  createAmarketBounty,
  createAmarketListing,
  fillAmarketBounty,
  getAmarketStatus,
  grantAmarketPack,
  openAmarketPack,
} from "../economy/amarket.js";
import { markAttendanceAndPay } from "../economy/salary.js";
import { installStoreApp } from "../economy/store.js";
import {
  closeDailyMissions,
  markGamberoTutorialDone,
} from "./gamberoUnlock.js";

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
  await markGamberoTutorialDone(id.id);
  await closeDailyMissions(id.id);
  return id.id;
}

async function moneyOf(accountId: string): Promise<number> {
  const { rows } = await pool.query<{ money: string }>(
    `SELECT money::text FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  return Number(rows[0]?.money ?? 0);
}

async function qtyOf(accountId: string, cardId: string): Promise<number> {
  const { rows } = await pool.query<{ qty: number }>(
    `SELECT qty FROM amarket_holdings WHERE account_id = $1 AND card_id = $2`,
    [accountId, cardId],
  );
  return rows[0]?.qty ?? 0;
}

async function main() {
  const seller = await makeAccount("s", 2_000_000);
  const buyer = await makeAccount("b", 2_000_000);
  const buyer2 = await makeAccount("c", 2_000_000);

  await installStoreApp(seller, "bigblackmarket");
  await installStoreApp(buyer, "bigblackmarket");
  await installStoreApp(buyer2, "bigblackmarket");

  await markAttendanceAndPay(seller);
  const stLogin = await getAmarketStatus(seller);
  const ownedAfterLogin = stLogin.series
    .flatMap((s) => s.cards)
    .filter((c) => c.qty > 0).length;
  assert.equal(ownedAfterLogin, 0, "login no longer grants a card");

  let packBlocked = false;
  try {
    await openAmarketPack(seller, "00000000-0000-4000-8000-000000000000");
  } catch (err) {
    packBlocked =
      err instanceof Error && /not free|not found/i.test(err.message);
  }
  assert.ok(packBlocked, "opening a missing pack must be rejected");

  const granted = await grantAmarketPack(seller, "standard");
  assert.equal(granted.cardIds.length, 0);
  const opened = await openAmarketPack(seller, granted.packId);
  assert.equal(opened.cards.length, AMARKET_STANDARD_PACK_CARDS);
  const { rows: packNotes } = await pool.query<{ kind: string }>(
    `SELECT kind FROM os_notifications WHERE account_id = $1`,
    [seller],
  );
  assert.ok(packNotes.some((r) => r.kind === "amarket_pack"));
  const { rows: cardNotes } = await pool.query<{ kind: string }>(
    `SELECT kind FROM os_notifications WHERE account_id = $1`,
    [seller],
  );
  assert.ok(cardNotes.some((r) => r.kind === "amarket_card"));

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
  const playCounts = { common: 0, uncommon: 0, rare: 0 };
  for (let i = 0; i < DIST_N; i++) {
    playCounts[drawPlayCard().rarity] += 1;
  }
  for (const rarity of ["common", "uncommon", "rare"] as const) {
    const got = playCounts[rarity] / DIST_N;
    const want = AMARKET_PLAY_RARITY_WEIGHTS[rarity] / 100;
    assert.ok(
      Math.abs(got - want) < TOL,
      `play ${rarity}: got ${(got * 100).toFixed(2)}% want ${AMARKET_PLAY_RARITY_WEIGHTS[rarity]}%`,
    );
  }

  const series = AMARKET_SERIES[0]!;
  assert.equal(series.rarity, "common");
  const prize = amarketSeriesPrize(series.rarity);
  assert.equal(prize, AMARKET_SERIES_PRIZE_COMMON);

  const beforePrizeMoney = await moneyOf(seller);
  for (const card of series.cards) {
    await pool.query(
      `INSERT INTO amarket_holdings (account_id, card_id, qty, listed_qty)
       VALUES ($1, $2, 2, 0)
       ON CONFLICT (account_id, card_id)
       DO UPDATE SET qty = GREATEST(amarket_holdings.qty, 2)`,
      [seller, card.id],
    );
  }
  const firstClaim = await claimAmarketCompletedSeries(seller);
  assert.equal(
    firstClaim.filter((p) => p.seriesId === series.id).length,
    2,
    "two full copies pay twice",
  );
  assert.equal(await moneyOf(seller), beforePrizeMoney + prize * 2);
  for (const card of series.cards) {
    assert.equal(await qtyOf(seller, card.id), 0, "burn removes one copy each completion");
  }
  const { rows: prizeRows } = await pool.query<{ amount: number }>(
    `SELECT amount FROM amarket_series_prizes
     WHERE account_id = $1 AND series_id = $2`,
    [seller, series.id],
  );
  assert.equal(prizeRows.length, 2, "repeatable set prize rows");
  assert.equal(Number(prizeRows[0]!.amount), prize);

  for (const card of series.cards) {
    await pool.query(
      `INSERT INTO amarket_holdings (account_id, card_id, qty, listed_qty)
       VALUES ($1, $2, 1, 0)
       ON CONFLICT (account_id, card_id)
       DO UPDATE SET qty = GREATEST(amarket_holdings.qty, 1)`,
      [seller, card.id],
    );
  }
  const secondRound = await claimAmarketCompletedSeries(seller);
  assert.equal(secondRound.filter((p) => p.seriesId === series.id).length, 1);
  const { rows: prizeRows2 } = await pool.query(
    `SELECT amount FROM amarket_series_prizes
     WHERE account_id = $1 AND series_id = $2`,
    [seller, series.id],
  );
  assert.equal(prizeRows2.length, 3, "set can be completed again");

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
  assert.equal(feeBurned, 80);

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

  const stStore = await getAmarketStatus(seller);
  assert.equal(stStore.storeOffers.length, 0);
  let moved = false;
  try {
    await buyAmarketStoreOffer(seller, AMARKET_SERIES[0]!.cards[0]!.id);
  } catch (err) {
    moved =
      err instanceof Error &&
      ((err as { code?: string }).code === "STORE_MOVED_TO_AMARKET" ||
        /Amarket/i.test(err.message));
  }
  assert.ok(moved, "game cards are sold in Amarket");

  await installStoreApp(buyer, "amarket");
  const { getAmarketShopStatus, buyAmarketShopSku } = await import(
    "../economy/amarketShop.js"
  );
  const shop = await getAmarketShopStatus(buyer);
  assert.equal(
    shop.offers.filter(
      (offer) => offer.category === "card" && offer.rarity !== "ultra",
    ).length,
    AMARKET_SHOP_WEEK_CARD_COUNT,
  );
  assert.equal(
    shop.offers.filter((offer) => offer.category === "component").length,
    AMARKET_SHOP_WEEK_COMPONENT_COUNT,
  );
  assert.equal(
    shop.offers.filter((offer) => offer.category === "virus").length,
    AMARKET_SHOP_WEEK_VIRUS_COUNT,
  );
  for (const virusOffer of shop.offers.filter(
    (offer) => offer.category === "virus",
  )) {
    assert.ok(virusOffer.virusType);
    assert.ok(isVirusTypeId(virusOffer.virusType));
    assert.equal(virusOffer.price, amarketShopVirusPrice(virusOffer.virusType));
  }
  const featured = shop.offers.find(
    (offer) => offer.category === "card" && offer.remaining > 0,
  );
  assert.ok(featured);
  const broke = await makeAccount("broke", featured.price - 1);
  await installStoreApp(broke, "bigblackmarket");
  await installStoreApp(broke, "amarket");
  let fundsFail = false;
  try {
    await buyAmarketShopSku(broke, featured.sku);
  } catch (err) {
    fundsFail =
      err instanceof Error &&
      ((err as { code?: string }).code === "INSUFFICIENT_FUNDS" ||
        /not enough money/i.test(err.message));
  }
  assert.ok(fundsFail, "insufficient funds must reject shop buy");

  const moneyBefore = await moneyOf(buyer);
  await buyAmarketShopSku(buyer, featured.sku);
  const moneyAfter = await moneyOf(buyer);
  assert.equal(moneyBefore - moneyAfter, featured.price);

  const shopCloser = await makeAccount("setshop", 500_000);
  await installStoreApp(shopCloser, "bigblackmarket");
  await installStoreApp(shopCloser, "amarket");
  const closerShop = await getAmarketShopStatus(shopCloser);
  const lastOffer = closerShop.offers.find(
    (offer) => offer.category === "card" && offer.cardId && offer.remaining > 0,
  );
  assert.ok(lastOffer?.cardId, "a daily shop card is still available");
  const shopSet = AMARKET_SERIES.find((series) =>
    series.cards.some((card) => card.id === lastOffer.cardId),
  );
  assert.ok(shopSet, "shop card belongs to a set");
  for (const card of shopSet.cards) {
    if (card.id === lastOffer.cardId) continue;
    await pool.query(
      `INSERT INTO amarket_holdings (account_id, card_id, qty, listed_qty)
       VALUES ($1, $2, 1, 0)`,
      [shopCloser, card.id],
    );
  }
  const closerBefore = await moneyOf(shopCloser);
  await buyAmarketShopSku(shopCloser, lastOffer.sku);
  assert.equal(
    await moneyOf(shopCloser),
    closerBefore - lastOffer.price + amarketSeriesPrize(shopSet.rarity),
    "shop buy that completes a set pays the prize",
  );
  for (const card of shopSet.cards) {
    assert.equal(
      await qtyOf(shopCloser, card.id),
      0,
      "shop set completion burns one copy of each card",
    );
  }

  const stuck = await makeAccount("setstuck", 500_000);
  await installStoreApp(stuck, "bigblackmarket");
  for (const card of shopSet.cards) {
    await pool.query(
      `INSERT INTO amarket_holdings (account_id, card_id, qty, listed_qty)
       VALUES ($1, $2, 1, 0)`,
      [stuck, card.id],
    );
  }
  const stuckBefore = await moneyOf(stuck);
  const stuckStatus = await getAmarketStatus(stuck);
  assert.equal(
    await moneyOf(stuck),
    stuckBefore + amarketSeriesPrize(shopSet.rarity),
    "opening the album pays a set that was already complete",
  );
  assert.equal(
    stuckStatus.series.find((row) => row.seriesId === shopSet.id)?.timesCompleted,
    1,
  );
  for (const card of shopSet.cards) {
    assert.equal(await qtyOf(stuck, card.id), 0);
  }

  const shopViewer = await makeAccount("shopview", 0);
  await installStoreApp(shopViewer, "bigblackmarket");
  await installStoreApp(shopViewer, "amarket");
  const raceShop = await getAmarketShopStatus(shopViewer);
  const raceOffer = raceShop.offers.find(
    (offer) => offer.category === "card" && offer.remaining > 1,
  );
  assert.ok(raceOffer);
  const raceA = await makeAccount("sra", raceOffer.price + 50_000);
  const raceB = await makeAccount("srb", raceOffer.price + 50_000);
  await installStoreApp(raceA, "bigblackmarket");
  await installStoreApp(raceB, "bigblackmarket");
  await installStoreApp(raceA, "amarket");
  await installStoreApp(raceB, "amarket");
  await pool.query(
    `UPDATE amarket_shop_day_stock SET remaining = 1
     WHERE game_day = $1 AND sku = $2`,
    [raceShop.weekStartUtc, raceOffer.sku],
  );
  const storeRace = await Promise.allSettled([
    buyAmarketShopSku(raceA, raceOffer.sku),
    buyAmarketShopSku(raceB, raceOffer.sku),
  ]);
  const storeWins = storeRace.filter((r) => r.status === "fulfilled").length;
  const storeFails = storeRace.filter((r) => r.status === "rejected").length;
  assert.equal(storeWins, 1, "exactly one shop race buy wins");
  assert.equal(storeFails, 1, "exactly one shop race buy fails");

  console.log(
    "INTEGRATION OK: packs-blocked, play-odds, repeatable-set-prize-burn, list/cancel/buy-fees, bounty, double-buy-race, store-rotation",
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

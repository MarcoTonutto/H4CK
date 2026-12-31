/**
 * Smoke: Amarket daily shop, player card trade, bounty fill.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import {
  AMARKET_SERIES,
  AMARKET_SHOP_WEEK_CARD_COUNT,
  AMARKET_SHOP_WEEK_COMPONENT_COUNT,
  AMARKET_SHOP_WEEK_VIRUS_COUNT,
  BIG_BLACK_MARKET_PRICE,
  amarketShopCardPrice,
  amarketShopCardSkus,
  amarketShopComponentSkus,
  amarketShopVirusPrice,
  amarketShopVirusSkus,
  amarketWeeklyStock,
  amarketWeeklyVirusStock,
  isVirusTypeId,
  serverComponentPrice,
} from "@h4ck/shared";
import { hashPassword } from "../auth/crypto.js";
import { pool } from "../db/pool.js";
import {
  buyAmarketListing,
  buyAmarketStoreOffer,
  createAmarketBounty,
  createAmarketListing,
  fillAmarketBounty,
  getAmarketStatus,
  grantAmarketPack,
  openAmarketPack,
} from "../economy/amarket.js";
import {
  buyAmarketShopSku,
  getAmarketShopStatus,
} from "../economy/amarketShop.js";
import { installStoreApp } from "../economy/store.js";
import {
  closeDailyMissions,
  markGamberoTutorialDone,
} from "./gamberoUnlock.js";

async function makeAccount(tag: string, money: number): Promise<string> {
  const email = `amarket-${tag}-${Date.now()}-${Math.random().toString(16).slice(2)}@test.local`;
  const hash = await hashPassword("test-password-ok");
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash) VALUES ($1, $2) RETURNING id`,
    [email, hash],
  );
  const id = rows[0]!.id;
  await pool.query(
    `INSERT INTO player_state (account_id, money, last_login_game_day)
     VALUES ($1, $2, CURRENT_DATE)`,
    [id, money],
  );
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0)`,
    [id],
  );
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
     VALUES ($1, $2, lower($2), '')
     ON CONFLICT DO NOTHING`,
    [id, `Am${tag}${Date.now().toString(36).slice(-4)}`],
  );
  await markGamberoTutorialDone(id);
  await closeDailyMissions(id);
  return id;
}

async function main() {
  const a = await makeAccount("a", 3_000_000_000);
  const b = await makeAccount("b", 500_000);

  const install = await installStoreApp(a, "bigblackmarket");
  assert.equal(install.paid, 0, "BigBlackMarket Get is free after Gambero");
  assert.equal(BIG_BLACK_MARKET_PRICE, 800, "BigBlackMarket catalog price stays");
  await installStoreApp(b, "bigblackmarket");
  const shopInstall = await installStoreApp(a, "amarket");
  assert.equal(shopInstall.paid, 0, "Amarket is free");
  await installStoreApp(b, "amarket");

  const afterInstall = await getAmarketStatus(a);
  assert.equal(afterInstall.storeOffers.length, 0);
  assert.equal(
    afterInstall.series[0]!.prize,
    100_000,
    "common set prize is 100000",
  );

  let storeMoved = false;
  try {
    await buyAmarketStoreOffer(a, AMARKET_SERIES[0]!.cards[0]!.id);
  } catch (err) {
    storeMoved =
      err instanceof Error &&
      ((err as { code?: string }).code === "STORE_MOVED_TO_AMARKET" ||
        /Amarket/i.test(err.message));
  }
  assert.ok(storeMoved, "BigBlackMarket no longer sells game cards");

  const shop = await getAmarketShopStatus(a);
  assert.equal(shop.installed, true);
  assert.equal(shop.weekStartUtc, shop.gameDayUtc);
  const nextDay = new Date(`${shop.gameDayUtc}T00:00:00.000Z`);
  nextDay.setUTCDate(nextDay.getUTCDate() + 1);
  assert.equal(shop.nextRestockOnUtc, nextDay.toISOString().slice(0, 10));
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

  const shopAgain = await getAmarketShopStatus(a);
  assert.deepEqual(
    shopAgain.offers.map((offer) => offer.sku).sort(),
    shop.offers.map((offer) => offer.sku).sort(),
    "the daily assortment stays the same until restock",
  );
  assert.deepEqual(
    shopAgain.offers.map((offer) => offer.sku),
    shop.offers.map((offer) => offer.sku),
    "the mixed shop order stays the same until restock",
  );
  const groupedShop = [
    ...shop.offers.filter((offer) => offer.category === "card"),
    ...shop.offers.filter((offer) => offer.category === "component"),
    ...shop.offers.filter((offer) => offer.category === "virus"),
    ...shop.offers.filter((offer) => offer.category === "special"),
  ];
  if (shop.offers.length > 2) {
    assert.notDeepEqual(
      shop.offers.map((offer) => offer.sku),
      groupedShop.map((offer) => offer.sku),
      "the shop shelf is mixed, not grouped by category",
    );
  }

  for (const sku of [
    ...amarketShopCardSkus(),
    ...amarketShopComponentSkus(),
    ...amarketShopVirusSkus(),
  ]) {
    await pool.query(
      `INSERT INTO amarket_shop_day_stock (game_day, sku, stock, remaining)
       VALUES ($1, $2, 3, 3)
       ON CONFLICT DO NOTHING`,
      [shop.weekStartUtc, sku],
    );
  }
  const trimmed = await getAmarketShopStatus(a);
  const cardOffers = trimmed.offers.filter((offer) => offer.category === "card");
  const partOffers = trimmed.offers.filter(
    (offer) => offer.category === "component",
  );
  const virusOffers = trimmed.offers.filter(
    (offer) => offer.category === "virus",
  );
  assert.equal(
    cardOffers.filter((offer) => offer.rarity !== "ultra").length,
    AMARKET_SHOP_WEEK_CARD_COUNT,
  );
  assert.equal(partOffers.length, AMARKET_SHOP_WEEK_COMPONENT_COUNT);
  assert.equal(virusOffers.length, AMARKET_SHOP_WEEK_VIRUS_COUNT);

  const card = cardOffers.find(
    (offer) => offer.remaining > 0 && offer.rarity !== "ultra",
  );
  assert.ok(card, "a shop card still has daily stock");
  const seriesRarity =
    card.rarity === "uncommon" || card.rarity === "rare"
      ? card.rarity
      : "common";
  assert.equal(card.price, amarketShopCardPrice(seriesRarity));
  const part = partOffers.find((offer) => offer.remaining > 0);
  assert.ok(part, "a shop component still has daily stock");
  assert.equal(
    part.price,
    serverComponentPrice(part.componentLevel ?? 1),
    "shop part price follows the shop list",
  );
  const partRate =
    part.componentLevel === 1
      ? 4
      : part.componentLevel === 2
        ? 2
        : part.componentLevel === 3
          ? 1
          : part.componentLevel === 4
            ? 0.5
            : 0.25;
  if (part.stock !== 3) {
    assert.equal(
      part.stock,
      amarketWeeklyStock(trimmed.connectedPlayers, partRate),
    );
  }
  for (const virusOffer of virusOffers) {
    assert.ok(virusOffer.virusType);
    assert.ok(isVirusTypeId(virusOffer.virusType));
    assert.equal(virusOffer.price, amarketShopVirusPrice(virusOffer.virusType));
    if (virusOffer.stock !== 3) {
      assert.equal(
        virusOffer.stock,
        amarketWeeklyVirusStock(trimmed.connectedPlayers),
      );
    }
  }
  const virus = virusOffers.find((offer) => offer.remaining > 0);
  assert.ok(virus, "a shop virus still has daily stock");

  const hiddenCard = amarketShopCardSkus().find(
    (sku) => !cardOffers.some((offer) => offer.sku === sku),
  );
  assert.ok(hiddenCard, "some cards stay off the daily shelf");
  let hiddenRejected = false;
  try {
    await buyAmarketShopSku(a, hiddenCard);
  } catch (err) {
    hiddenRejected =
      err instanceof Error &&
      ((err as { code?: string }).code === "SHOP_SOLD_OUT" ||
        /sold out/i.test(err.message));
  }
  assert.ok(hiddenRejected, "a card not on sale today cannot be bought");

  const afterBuy = await buyAmarketShopSku(a, card.sku);
  const bought = afterBuy.offers.find((offer) => offer.sku === card.sku);
  assert.equal(bought?.remaining, card.remaining - 1);
  await buyAmarketShopSku(a, part.sku);
  const statusAfterPart = await getAmarketStatus(a);
  assert.ok(
    (statusAfterPart.components ?? []).some(
      (row) =>
        row.kind === part.componentKind && row.level === part.componentLevel,
    ),
  );
  const moneyBeforeVirus = (
    await pool.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1`,
      [a],
    )
  ).rows[0];
  await buyAmarketShopSku(a, virus.sku);
  const moneyAfterVirus = (
    await pool.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1`,
      [a],
    )
  ).rows[0];
  assert.equal(
    Number(moneyBeforeVirus?.money ?? 0) - Number(moneyAfterVirus?.money ?? 0),
    virus.price,
  );
  const ownedVirus = await pool.query<{ n: string }>(
    `SELECT COUNT(*)::text AS n FROM viruses
     WHERE owner_account_id = $1 AND virus_type = $2 AND status = 'ready'`,
    [a, virus.virusType],
  );
  assert.equal(Number(ownedVirus.rows[0]?.n ?? 0), 1);

  const granted = await grantAmarketPack(a, "standard");
  assert.ok(granted.packId);
  const opened = await openAmarketPack(a, granted.packId);
  assert.equal(opened.cards.length, 3);

  const sellable = opened.status.series
    .flatMap((s) => s.cards)
    .find((c) => c.availableQty >= 1);
  assert.ok(sellable);

  const listing = await createAmarketListing(a, sellable.cardId, 1, 500);
  await buyAmarketListing(b, listing.id);

  const need = AMARKET_SERIES[0]!.cards[0]!;
  await pool.query(
    `INSERT INTO amarket_holdings (account_id, card_id, qty, listed_qty)
     VALUES ($1, $2, 2, 0)
     ON CONFLICT (account_id, card_id)
     DO UPDATE SET qty = GREATEST(amarket_holdings.qty, 2)`,
    [a, need.id],
  );
  const bounty = await createAmarketBounty(b, need.id, 1, 400);
  await fillAmarketBounty(a, bounty.id);

  console.log("SMOKE OK: amarket shop+list+buy+bounty");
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

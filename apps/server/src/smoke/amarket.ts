/**
 * Smoke: Amarket weekly shop, player card trade, bounty fill.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import {
  AMARKET_SERIES,
  BIG_BLACK_MARKET_PRICE,
  amarketWeeklyStock,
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
  const a = await makeAccount("a", 500_000);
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
  const commonSample = shop.offers.find(
    (offer) => offer.category === "card" && offer.rarity === "common",
  );
  assert.ok(commonSample);
  assert.equal(
    commonSample.stock,
    amarketWeeklyStock(shop.connectedPlayers, 4),
  );
  const common = shop.offers.find(
    (offer) =>
      offer.category === "card" &&
      offer.rarity === "common" &&
      offer.remaining > 0,
  );
  assert.ok(common, "a common shop card still has weekly stock");
  const partSample = shop.offers.find(
    (offer) => offer.sku === "component:hard_disk:1",
  );
  assert.ok(partSample);
  assert.equal(partSample.stock, amarketWeeklyStock(shop.connectedPlayers, 4));
  const part = shop.offers.find(
    (offer) =>
      offer.category === "component" &&
      offer.componentLevel === 1 &&
      offer.remaining > 0,
  );
  assert.ok(part, "a level 1 component still has weekly stock");
  const virus = shop.offers.find((offer) => offer.category === "virus");
  assert.ok(virus);

  const afterBuy = await buyAmarketShopSku(a, common.sku);
  const bought = afterBuy.offers.find((offer) => offer.sku === common.sku);
  assert.equal(bought?.remaining, common.remaining - 1);
  await buyAmarketShopSku(a, part.sku);
  const statusAfterPart = await getAmarketStatus(a);
  assert.ok((statusAfterPart.components ?? []).some((row) => row.level === 1));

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

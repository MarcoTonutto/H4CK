/**
 * Smoke: Amarket install, store buy, listing buy, bounty fill.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import { AMARKET_SERIES, BIG_BLACK_MARKET_PRICE } from "@h4ck/shared";
import { hashPassword } from "../auth/crypto.js";
import { pool } from "../db/pool.js";
import {
  buyAmarketListing,
  buyAmarketStoreOffer,
  createAmarketBounty,
  createAmarketListing,
  fillAmarketBounty,
  getAmarketStatus,
  openAmarketPack,
} from "../economy/amarket.js";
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
    `INSERT INTO player_state (account_id, money) VALUES ($1, $2)`,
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
  const a = await makeAccount("a", 100_000);
  const b = await makeAccount("b", 100_000);

  const install = await installStoreApp(a, "bigblackmarket");
  assert.equal(install.paid, 0, "BigBlackMarket Get is free after Gambero");
  assert.equal(BIG_BLACK_MARKET_PRICE, 800, "BigBlackMarket catalog price stays");
  await installStoreApp(b, "bigblackmarket");

  const afterInstall = await getAmarketStatus(a);
  assert.ok(afterInstall.storeOffers.length >= 2);
  assert.ok(afterInstall.storeOffers.length <= 3);
  assert.ok(afterInstall.storeRotation.nextChangeOnUtc);
  assert.equal(
    afterInstall.series[0]!.prize,
    100_000,
    "common set prize is 100000",
  );

  let packBlocked = false;
  try {
    await openAmarketPack(a, "standard");
  } catch (err) {
    packBlocked =
      err instanceof Error &&
      ((err as { code?: string }).code === "PACKS_NOT_SOLD" ||
        /not sold/i.test(err.message));
  }
  assert.ok(packBlocked, "pack purchase must be rejected");

  const offer = afterInstall.storeOffers[0]!;
  await pool.query(
    `UPDATE player_state SET money = money + $2 WHERE account_id = $1`,
    [a, offer.price],
  );
  const afterStore = await buyAmarketStoreOffer(a, offer.cardId);
  assert.ok(
    afterStore.storeOffers.find((o) => o.cardId === offer.cardId)
      ?.purchasedByViewer,
  );

  const { rows: notes } = await pool.query<{ kind: string }>(
    `SELECT kind FROM os_notifications WHERE account_id = $1`,
    [a],
  );
  assert.ok(
    notes.some((r) => r.kind === "amarket_card"),
    "store buy must notify the card",
  );

  const sellable = afterStore.series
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

  const { rows: audit } = await pool.query<{ kind: string }>(
    `SELECT kind FROM amarket_audit_log WHERE account_id = $1`,
    [a],
  );
  assert.ok(audit.some((r) => r.kind === "store_buy"));

  console.log("SMOKE OK: amarket store+list+buy+bounty");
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

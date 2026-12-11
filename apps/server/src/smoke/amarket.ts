/**
 * Smoke: Amarket install, login grant, pack open, listing buy, bounty fill.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import {
  AMARKET_PRICE,
  AMARKET_PREMIUM_PACK_PRICE,
  AMARKET_SERIES,
  AMARKET_STANDARD_PACK_CARDS,
  AMARKET_STANDARD_PACK_PRICE,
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
  openAmarketPack,
} from "../economy/amarket.js";
import { markAttendanceAndPay } from "../economy/salary.js";
import { installStoreApp } from "../economy/store.js";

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
  return id;
}

async function main() {
  const a = await makeAccount("a", 100_000);
  const b = await makeAccount("b", 100_000);

  const install = await installStoreApp(a, "amarket");
  assert.equal(install.paid, AMARKET_PRICE);
  await installStoreApp(b, "amarket");

  await markAttendanceAndPay(a);
  const afterLogin = await getAmarketStatus(a);
  assert.equal(afterLogin.loginCardGrantedToday, true);
  assert.ok(afterLogin.storeOffers.length >= 2);
  assert.ok(afterLogin.storeOffers.length <= 3);
  assert.ok(afterLogin.storeRotation.nextChangeOnUtc);

  const offer = afterLogin.storeOffers[0]!;
  await pool.query(
    `UPDATE player_state SET money = money + $2 WHERE account_id = $1`,
    [a, offer.price],
  );
  const afterStore = await buyAmarketStoreOffer(a, offer.cardId);
  assert.ok(
    afterStore.storeOffers.find((o) => o.cardId === offer.cardId)
      ?.purchasedByViewer,
  );

  const beforePackMoney = Number(
    (
      await pool.query<{ money: string }>(
        `SELECT money::text FROM player_state WHERE account_id = $1`,
        [a],
      )
    ).rows[0]?.money ?? 0,
  );
  const stdInfo = afterStore.packs.find((p) => p.kind === "standard");
  assert.ok(stdInfo);
  assert.equal(stdInfo.price, AMARKET_STANDARD_PACK_PRICE);
  assert.equal(stdInfo.rarityOdds.common, 68);
  assert.equal(stdInfo.rarityOdds.uncommon, 27);
  assert.equal(stdInfo.rarityOdds.rare, 5);
  const premInfo = afterStore.packs.find((p) => p.kind === "premium");
  assert.ok(premInfo);
  assert.equal(premInfo.price, AMARKET_PREMIUM_PACK_PRICE);
  assert.equal(premInfo.rarityOdds.common, 50);
  assert.equal(premInfo.rarityOdds.uncommon, 40);
  assert.equal(premInfo.rarityOdds.rare, 10);

  const pack = await openAmarketPack(a, "standard");
  assert.equal(pack.cards.length, AMARKET_STANDARD_PACK_CARDS);
  assert.equal(pack.status.money, beforePackMoney - AMARKET_STANDARD_PACK_PRICE);
  assert.ok(
    pack.status.money <=
      100_000 - AMARKET_PRICE - AMARKET_STANDARD_PACK_PRICE + offer.price,
  );

  const sellable = pack.status.series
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
  assert.ok(audit.some((r) => r.kind === "login_grant"));
  assert.ok(audit.some((r) => r.kind === "pack_open"));

  console.log("SMOKE OK: amarket login+store+pack+list+buy+bounty");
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

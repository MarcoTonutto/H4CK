/**
 * Smoke for daily trade jobs: Mail and BigBlackMarket offers and completion.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import {
  AMARKET_SERIES,
  MISSIONS_DAILY_COUNT,
  MISSIONS_TRADE_DATA_MIN,
  MISSIONS_TRADE_KINDS,
  cheapestServerHubUpgradePrice,
  missionsDailyRewardMoney,
  missionsTradeBrief,
  missionsTradeMinQty,
  type MissionTradeKind,
  type TargetKind,
} from "@h4ck/shared";
import { hashPassword } from "../auth/crypto.js";
import { getGlobalClock } from "../clock.js";
import { pool } from "../db/pool.js";
import {
  buyAmarketListing,
  createAmarketBounty,
  createAmarketListing,
  fillAmarketBounty,
} from "../economy/amarket.js";
import { createMarketBounty, fillMarketBounty } from "../economy/bounty.js";
import { attemptBuyData } from "../economy/hooks.js";
import { setInventoryLock } from "../economy/itemLock.js";
import { sendMail } from "../economy/mail.js";
import { createMarketListing } from "../economy/market.js";
import { getMissionsStatus, onMissionTrade } from "../missions/service.js";
import {
  buyAmarketShopSku,
  getAmarketShopStatus,
} from "../economy/amarketShop.js";
import { pickDailyMission, pickDailyMissions } from "../missions/targets.js";
import { listFeasibleTradeMissions } from "../missions/trades.js";
import { upsertMyProfile } from "../social/profile.js";
import { markGamberoTutorialDone } from "./gamberoUnlock.js";

interface Player {
  id: string;
  nick: string;
}

const MIN = MISSIONS_TRADE_DATA_MIN;
const REWARD = missionsDailyRewardMoney(
  cheapestServerHubUpgradePrice({
    memoryLevel: 1,
    powerLevel: 0,
    speedLevel: 0,
    securityLevel: 0,
    lootLevel: 0,
  }),
);
const accounts: string[] = [];
const stamp = Date.now().toString(36).slice(-6);
const series = AMARKET_SERIES[0]!;
const card = series.cards[0]!.id;
const today = getGlobalClock().gameDayUtc;

async function player(money = 0, apps = ["mail", "bigblackmarket", "amarket"]) {
  const nick = `Mt${stamp}${accounts.length}`;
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
  for (const app of ["userfaces", ...apps]) {
    await pool.query(
      `INSERT INTO installed_apps (account_id, app_id, paid_price) VALUES ($1, $2, 0)`,
      [id, app],
    );
  }
  await upsertMyProfile(id, nick, "trade");
  await markGamberoTutorialDone(id);
  return { id, nick };
}

let subjects: { id: string; kind: TargetKind; label: string }[] = [];

async function giveData(p: Player, qty: number, infected = false, s = 0) {
  const subject = subjects[s]!;
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO data_packets (
       owner_account_id, subject_kind, subject_id, subject_label,
       qty, source, usable_for_scam_sale, still_occupies_memory,
       infection_active, infection_creator_account_id,
       infection_camouflager_account_id, infection_virus_type
     ) VALUES ($1, $2, $3, $4, $5, 'steal', TRUE, TRUE, $6,
       CASE WHEN $6 THEN $1::uuid END, CASE WHEN $6 THEN $1::uuid END,
       CASE WHEN $6 THEN 'slow_hack' END)
     RETURNING id`,
    [p.id, subject.kind, subject.id, subject.label, qty, infected],
  );
  await pool.query(
    `UPDATE player_state SET memory_used = memory_used + $2 WHERE account_id = $1`,
    [p.id, qty],
  );
  return rows[0]!.id;
}

async function giveCard(p: Player, cardId = card, qty = 1) {
  await pool.query(
    `INSERT INTO amarket_holdings (account_id, card_id, qty, listed_qty)
     VALUES ($1, $2, $3, 0)
     ON CONFLICT (account_id, card_id)
     DO UPDATE SET qty = amarket_holdings.qty + $3`,
    [p.id, cardId, qty],
  );
}

async function giveInfectedCard(p: Player) {
  await giveCard(p);
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO infected_card_groups (
       account_id, card_id, qty, creator_account_id,
       camouflager_account_id, virus_type
     ) VALUES ($1, $2, 1, $1, $1, 'slow_hack') RETURNING id`,
    [p.id, card],
  );
  return rows[0]!.id;
}

async function offer(p: Player, kind: MissionTradeKind) {
  const qty = missionsTradeMinQty(kind);
  await pool.query(`DELETE FROM player_missions WHERE account_id = $1`, [p.id]);
  await pool.query(
    `INSERT INTO player_missions (
       account_id, kind, period_key, title, brief, reward_money, steps
     ) VALUES ($1, 'daily', $2, 'Daily mission', $3, $4, $5::jsonb)`,
    [
      p.id,
      today,
      missionsTradeBrief(kind, qty),
      REWARD,
      JSON.stringify([{ kind, done: false, qty }]),
    ],
  );
  // Fill the rest of the day with jobs no trade can finish.
  await pool.query(
    `INSERT INTO player_missions (
       account_id, kind, period_key, slot, title, brief, reward_money, targets
     ) SELECT $1, 'daily', $2, slot, 'Daily mission', 'Other', $3, $4::jsonb
       FROM generate_series(2, $5::int) AS slot`,
    [
      p.id,
      today,
      REWARD,
      JSON.stringify([
        { kind: "npc", id: "none", label: "None", done: false, hackType: "spy" },
      ]),
      MISSIONS_DAILY_COUNT,
    ],
  );
}

async function status(p: Player) {
  const { rows } = await pool.query<{ status: string }>(
    `SELECT status FROM player_missions
     WHERE account_id = $1 AND kind = 'daily' AND period_key = $2
     ORDER BY slot`,
    [p.id, today],
  );
  return rows[0]?.status;
}

async function money(p: Player) {
  const { rows } = await pool.query<{ money: string }>(
    `SELECT money::text FROM player_state WHERE account_id = $1`,
    [p.id],
  );
  return Number(rows[0]!.money);
}

async function setMoney(p: Player, value: number) {
  await pool.query(`UPDATE player_state SET money = $2 WHERE account_id = $1`, [
    p.id,
    value,
  ]);
}

async function can(p: Player, kind: MissionTradeKind) {
  return (await listFeasibleTradeMissions(p.id)).includes(kind);
}

function mailData(from: Player, to: Player, qty: number) {
  return sendMail(from.id, {
    toNick: to.nick,
    title: "Data",
    dataSubjectKind: subjects[0]!.kind,
    dataSubjectId: subjects[0]!.id,
    dataQty: qty,
  });
}

function mailCard(from: Player, to: Player, infectedCardId?: string) {
  return sendMail(from.id, {
    toNick: to.nick,
    title: "Card",
    cardId: card,
    infectedCardId,
  });
}

/** Force the draw onto the last entry, which is a trade job when any is open. */
async function withLastDraw<T>(run: () => Promise<T>): Promise<T> {
  const original = Math.random;
  Math.random = () => 0.999999;
  try {
    return await run();
  } finally {
    Math.random = original;
  }
}

async function main() {
  subjects = (
    await pool.query<{ id: string; kind: TargetKind; label: string }>(
      `SELECT id, kind, label FROM world_targets WHERE kind = 'company' ORDER BY id LIMIT 2`,
    )
  ).rows;
  const seller = await player(100_000);
  const a = await player();

  // Offers follow what the player can do now.
  assert.deepEqual(await listFeasibleTradeMissions(a.id), []);
  const bare = await player(1_000_000, []);
  await giveCard(bare);
  await giveData(bare, 50);
  assert.deepEqual(await listFeasibleTradeMissions(bare.id), []);

  await giveData(a, MIN - 1);
  await giveData(a, 5, false, 1);
  assert.equal(await can(a, "mail_data"), false, "data of two targets");
  await giveData(a, 1);
  assert.equal(await can(a, "mail_data"), true);
  const lock = {
    kind: "data" as const,
    subjectKind: subjects[0]!.kind,
    subjectId: subjects[0]!.id,
  };
  await setInventoryLock(a.id, { ...lock, locked: true });
  assert.equal(await can(a, "mail_data"), false, "locked data");
  await setInventoryLock(a.id, { ...lock, locked: false });

  await giveCard(a);
  assert.equal(await can(a, "mail_card"), true);
  await setInventoryLock(a.id, { kind: "card", cardId: card, locked: true });
  assert.equal(await can(a, "mail_card"), false, "locked card");
  await setInventoryLock(a.id, { kind: "card", cardId: card, locked: false });
  await createAmarketListing(a.id, card, 1, 500);
  assert.equal(await can(a, "mail_card"), false, "listed card");
  assert.equal(await can(a, "buy_card"), false, "own listing");
  await pool.query(
    `DELETE FROM amarket_card_listings WHERE seller_account_id = $1`,
    [a.id],
  );
  await pool.query(`DELETE FROM amarket_holdings WHERE account_id = $1`, [
    a.id,
  ]);

  await setMoney(a, 1000);
  await createMarketListing(seller.id, await giveData(seller, MIN - 1), 100);
  assert.equal(await can(a, "buy_data"), false, "listing too small");
  const listing = await createMarketListing(
    seller.id,
    await giveData(seller, MIN),
    990,
  );
  assert.equal(await can(a, "buy_data"), false, "fee not covered");
  await setMoney(a, 1009);
  assert.equal(await can(a, "buy_data"), true);
  await pool.query(
    `UPDATE player_state SET memory_cap = 20 WHERE account_id = $1`,
    [a.id],
  );
  assert.equal(await can(a, "buy_data"), false, "no Disk space");
  await pool.query(
    `UPDATE player_state SET memory_cap = 1000 WHERE account_id = $1`,
    [a.id],
  );

  await giveCard(seller, card, 5);
  const cardListing = await createAmarketListing(seller.id, card, 1, 500);
  assert.equal(await can(a, "buy_card"), true);
  await setInventoryLock(seller.id, {
    kind: "card",
    cardId: card,
    locked: true,
  });
  assert.equal(await can(a, "buy_card"), false, "seller locked the card");
  await setInventoryLock(seller.id, {
    kind: "card",
    cardId: card,
    locked: false,
  });

  const b = await player(60_000);
  await pool.query(
    `UPDATE amarket_card_listings SET price = 10000000 WHERE id = $1`,
    [cardListing.id],
  );
  assert.equal(await can(b, "buy_card"), true, "Amarket shop card");
  const shop = await getAmarketShopStatus(b.id);
  await pool.query(
    `UPDATE amarket_shop_day_stock SET remaining = 0 WHERE game_day = $1 AND sku LIKE 'card:%'`,
    [shop.weekStartUtc],
  );
  assert.equal(await can(b, "buy_card"), false, "shop cards used up");
  await pool.query(
    `UPDATE amarket_shop_day_stock SET remaining = stock WHERE game_day = $1 AND sku LIKE 'card:%'`,
    [shop.weekStartUtc],
  );
  await pool.query(
    `UPDATE amarket_card_listings SET price = 500 WHERE id = $1`,
    [cardListing.id],
  );

  // Uniform draw over hack types and trade jobs.
  const original = Math.random;
  const drawn: (MissionTradeKind | null)[] = [];
  try {
    for (let i = 0; i < 200; i += 1) {
      Math.random = () => (i + 0.5) / 200;
      const pick = await pickDailyMission(bare.id, MISSIONS_TRADE_KINDS);
      drawn.push(pick!.trade);
    }
  } finally {
    Math.random = original;
  }
  const counts = MISSIONS_TRADE_KINDS.map(
    (kind) => drawn.filter((d) => d === kind).length,
  );
  assert.ok(drawn.includes(null), "hacks stay in the draw");
  assert.ok(counts[0]! > 0 && Math.max(...counts) - Math.min(...counts) <= 1);

  // The real offer carries the usual daily reward.
  const offered = (await withLastDraw(() => getMissionsStatus(a.id))).dailyMissions[0]!;
  assert.equal(offered.targets.length, 0);
  assert.equal(offered.steps[0]!.kind, "buy_card");
  assert.equal(offered.rewardMoney, REWARD);
  const full = await getMissionsStatus(a.id);
  assert.equal(full.dailyMissions.length, MISSIONS_DAILY_COUNT);
  assert.ok(full.weeklyMissions.every((m) => m.steps.length === 0));
  assert.deepEqual(
    full.dailyMissions.map((m) => m.steps[0]?.kind),
    ["buy_card", "buy_data", "mail_data"],
    "trade jobs do not repeat in one day",
  );
  for (let i = 0; i < 20; i += 1) {
    const picks = await pickDailyMissions(bare.id, MISSIONS_TRADE_KINDS, 3);
    const types = picks.map((m) => m.trade ?? m.targets[0]!.hackType);
    assert.equal(new Set(types).size, 3, `distinct types: ${types}`);
  }

  // An action before any offer draws the job first, then completes it.
  const early = await player(0, ["mail"]);
  await giveCard(early);
  await withLastDraw(() => mailCard(early, seller));
  assert.equal(await status(early), "completed");
  assert.equal(await money(early), REWARD);

  // Mail.
  await offer(a, "mail_data");
  await giveData(a, 20);
  await mailData(a, seller, MIN - 1);
  await mailData(a, seller, MIN - 1);
  await sendMail(a.id, {
    toNick: seller.nick,
    title: "Empty",
    body: "Hi",
    dataQty: MIN,
  });
  assert.equal(await status(a), "offered", "separate sends do not add up");
  await giveCard(a);
  await mailCard(a, seller);
  assert.equal(await status(a), "offered", "a card is not data");
  const before = await money(a);
  await mailData(a, seller, MIN);
  assert.equal(await status(a), "completed");
  assert.equal(await money(a), before + REWARD);
  assert.equal(
    await onMissionTrade(a.id, [{ kind: "mail_data", qty: MIN }]),
    0,
  );
  assert.equal((await getMissionsStatus(a.id)).dailyMissions[0]!.steps[0]!.done, true);

  await offer(a, "mail_card");
  await giveCard(a);
  await mailCard(a, seller);
  assert.equal(await status(a), "completed");

  // Purchases and Bounties.
  await setMoney(a, 100_000);
  await offer(a, "buy_data");
  await createMarketListing(
    seller.id,
    await giveData(seller, MIN - 1),
    100,
  ).then((small) => attemptBuyData(a.id, { listingId: small.id }));
  const bounty = await createMarketBounty(
    a.id,
    "company",
    subjects[0]!.id,
    MIN,
    100,
  );
  await giveData(seller, MIN);
  await fillMarketBounty(seller.id, bounty.id);
  assert.equal(await status(a), "offered", "data Bounty does not count");
  const bought = await attemptBuyData(a.id, { listingId: listing.id });
  assert.equal(await status(a), "completed");
  assert.equal(bought.balanceAfter, await money(a));

  await offer(a, "buy_card");
  const cardBounty = await createAmarketBounty(a.id, card, 1, 100);
  await fillAmarketBounty(seller.id, cardBounty.id);
  assert.equal(await status(a), "offered", "card Bounty does not count");
  await buyAmarketListing(a.id, cardListing.id);
  assert.equal(await status(a), "completed");

  await offer(a, "buy_card");
  const shopNow = await getAmarketShopStatus(a.id);
  const shopCard = shopNow.offers.find(
    (offer) => offer.category === "card" && offer.remaining > 0,
  );
  assert.ok(shopCard);
  await buyAmarketShopSku(a.id, shopCard.sku);
  assert.equal(await status(a), "completed");

  // A card consumed at once by a completed series still counts.
  const collector = await player(1000);
  for (const c of series.cards.slice(1)) await giveCard(collector, c.id);
  await offer(collector, "buy_card");
  await buyAmarketListing(
    collector.id,
    (await createAmarketListing(seller.id, card, 1, 100)).id,
  );
  assert.equal(await status(collector), "completed");

  // Infected items count.
  const c = await player(1000);
  const infectedData = await giveInfectedCardAndData(c);
  assert.equal(await can(c, "mail_card"), true);
  assert.equal(await can(c, "mail_data"), true);
  await offer(c, "mail_card");
  await mailCard(c, seller, infectedData.card);
  assert.equal(await status(c), "completed");
  await offer(c, "mail_data");
  await sendMail(c.id, {
    toNick: seller.nick,
    title: "Data",
    packetId: infectedData.data,
    dataQty: MIN,
  });
  assert.equal(await status(c), "completed");
  const bait = await giveInfectedCardAndData(seller);
  await offer(c, "buy_data");
  await attemptBuyData(c.id, {
    listingId: (await createMarketListing(seller.id, bait.data, 100)).id,
  });
  assert.equal(await status(c), "completed");
  await offer(c, "buy_card");
  await buyAmarketListing(
    c.id,
    (await createAmarketListing(seller.id, card, 1, 100, bait.card)).id,
  );
  assert.equal(await status(c), "completed");

  // A card at the lowest price counts only for a player who can pay it.
  const broke = await player(0, ["bigblackmarket"]);
  const cheap = await player(1, ["bigblackmarket"]);
  assert.equal(await can(cheap, "buy_card"), false);
  await giveCard(seller);
  const lowest = await createAmarketListing(seller.id, card, 1, 1);
  assert.equal(await can(broke, "buy_card"), false);
  assert.equal(await can(cheap, "buy_card"), true, "card listing priced at 1");
  await withLastDraw(() => buyAmarketListing(cheap.id, lowest.id));
  assert.equal(await status(cheap), "completed");
  assert.equal(await money(cheap), REWARD);

  // One Mail with a card and data finishes both jobs and earns the pack.
  const both = await player(0, ["mail"]);
  await giveCard(both);
  await giveData(both, MIN);
  await offer(both, "mail_data");
  await pool.query(
    `UPDATE player_missions SET targets = '[]'::jsonb, steps = $2::jsonb
     WHERE account_id = $1 AND slot = 2`,
    [both.id, JSON.stringify([{ kind: "mail_card", done: false, qty: 1 }])],
  );
  await pool.query(
    `UPDATE player_missions SET status = 'completed', completed_at = now()
     WHERE account_id = $1 AND slot = 3`,
    [both.id],
  );
  await sendMail(both.id, {
    toNick: seller.nick,
    title: "Both",
    cardId: card,
    dataSubjectKind: subjects[0]!.kind,
    dataSubjectId: subjects[0]!.id,
    dataQty: MIN,
  });
  assert.equal(await money(both), REWARD * 2);
  const earned = (await getMissionsStatus(both.id)).dailyBonus!;
  assert.equal(earned.granted, true);
  assert.equal(earned.pack, "standard");
  const held = await pool.query<{ n: number }>(
    `SELECT COUNT(*)::int AS n FROM inventory_packs
     WHERE account_id = $1 AND status = 'held'`,
    [both.id],
  );
  assert.equal(held.rows[0]!.n, 1);
}

async function giveInfectedCardAndData(p: Player) {
  return {
    card: await giveInfectedCard(p),
    data: await giveData(p, MIN, true),
  };
}

/** Set aside listings left by other runs so the offer checks are exact. */
async function hideForeign(table: string): Promise<() => Promise<void>> {
  const { rows } = await pool.query<{ id: string }>(
    `UPDATE ${table} SET status = 'cancelled' WHERE status = 'active' RETURNING id`,
  );
  return async () => {
    await pool.query(
      `UPDATE ${table} SET status = 'active' WHERE id = ANY($1::uuid[])`,
      [rows.map((r) => r.id)],
    );
  };
}

const restore = [
  await hideForeign("market_listings"),
  await hideForeign("amarket_card_listings"),
];
let failed = false;
try {
  await main();
  console.log("SMOKE OK: missions trade offers and completion");
} catch (err) {
  failed = true;
  console.error(err);
} finally {
  for (const undo of restore) await undo();
  await pool.query(`DELETE FROM accounts WHERE id = ANY($1::uuid[])`, [
    accounts,
  ]);
  await pool.end();
}
process.exit(failed ? 1 : 0);

/**
 * Complete virus flow through the HTTP routes: creation, sale, purchase,
 * camouflage, and sale of infected cards and data.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mock } from "node:test";
import {
  AMARKET_SERIES,
  VIRUS_CAMOUFLAGE_COST,
  VIRUS_CREATE_DATA_COST,
  bigBlackMarketBuyerTotal,
  bigBlackMarketSellerPayout,
  npcSalePrice,
  type VirusTypeId,
} from "@h4ck/shared";
import cookie from "@fastify/cookie";
import Fastify from "fastify";
import { createSessionToken, hashPassword, hashToken } from "../auth/crypto.js";
import { COOKIE_NAME } from "../auth/session.js";
import { config } from "../config.js";
import { pool } from "../db/pool.js";
import { downloadMailAttachments, markMailRead } from "../economy/mail.js";
import { mailRoutes } from "../routes/mail.js";
import { readFile } from "node:fs/promises";
import {
  NEWBIE_SHIELD_COLUMNS,
  isNewbieProtected,
  newbieShieldInputFromRow,
} from "../h4ck/newbie.js";
import { claimAmarketCompletedSeries } from "../economy/amarket.js";
import { startHack } from "../h4ck/jobs.js";
import { listTargetsFor } from "../h4ck/targets.js";
import { sumCleanScamQtyOnSubject } from "../h4ck/packets.js";
import {
  pickDailyTargets,
  pickWeeklyTargets,
  replaceFakeNewserJobsWithoutApp,
} from "../missions/targets.js";
import { amarketRoutes } from "../routes/amarket.js";
import { marketRoutes } from "../routes/market.js";
import { virusRoutes } from "../routes/virus.js";
import {
  closeDailyMissions,
  markGamberoTutorialDone,
} from "./gamberoUnlock.js";

interface Account {
  id: string;
  nick: string;
  cookie: string;
}

const accounts: string[] = [];
const app = Fastify({ logger: false });
let passwordHash = "";

async function makeAccount(newbie = false): Promise<Account> {
  const nick = `vt${randomUUID().replaceAll("-", "").slice(0, 14)}`;
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash, os_first_install_completed_at, alpha_welcome_dismissed_at)
     VALUES ($1, $2, now(), now()) RETURNING id`,
    [`${nick}@example.com`, passwordHash],
  );
  const id = rows[0]!.id;
  accounts.push(id);
  await pool.query(
    `INSERT INTO player_state (account_id, money, memory_cap, newbie_shield_ended)
     VALUES ($1, 5000000, 100000, $2)`,
    [id, !newbie],
  );
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0), ($1, 'bigblackmarket', 0),
            ($1, 'virus', 0), ($1, 'mail', 0)`,
    [id],
  );
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower)
     VALUES ($1, $2, lower($2))`,
    [id, nick],
  );
  await markGamberoTutorialDone(id);
  await closeDailyMissions(id);
  const token = createSessionToken();
  await pool.query(
    `INSERT INTO sessions (account_id, token_hash, expires_at)
     VALUES ($1, $2, now() + interval '1 hour')`,
    [id, hashToken(token)],
  );
  return { id, nick, cookie: `${COOKIE_NAME}=${token}` };
}

// The routes return several response shapes; each assertion checks the fields it needs.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Body = any;

async function call(
  who: Account,
  method: "GET" | "POST",
  url: string,
  payload?: Record<string, unknown>,
  expected = 200,
): Promise<Body> {
  const response = await app.inject({
    method,
    url,
    headers: { cookie: who.cookie },
    ...(method === "POST" ? { payload: payload ?? {} } : {}),
  });
  if (expected === 200) {
    assert.equal(
      response.statusCode,
      200,
      `${method} ${url}: ${response.body}`,
    );
  } else {
    assert.equal(
      response.statusCode,
      expected,
      `${method} ${url}: ${response.body}`,
    );
  }
  return response.json();
}

const get = (who: Account, url: string) => call(who, "GET", url);
const post = (
  who: Account,
  url: string,
  payload: Record<string, unknown> = {},
  expected = 200,
) => call(who, "POST", url, payload, expected);

async function one(sql: string, values: unknown[] = []): Promise<Body> {
  return (await pool.query(sql, values)).rows[0];
}

async function money(who: Account): Promise<number> {
  return Number(
    (
      await one(`SELECT money FROM player_state WHERE account_id = $1`, [
        who.id,
      ])
    ).money,
  );
}

async function virus(id: string): Promise<Body> {
  return one(`SELECT * FROM viruses WHERE id = $1`, [id]);
}

async function addData(
  who: Account,
  qty: number,
  subject = `test-${randomUUID().slice(0, 8)}`,
): Promise<string> {
  const row = await one(
    `INSERT INTO data_packets (
       owner_account_id, subject_kind, subject_id, subject_label,
       qty, source, usable_for_scam_sale, still_occupies_memory
     ) VALUES ($1, 'npc', $2, 'DunaTheDog', $3, 'steal', TRUE, TRUE)
     RETURNING id`,
    [who.id, subject, qty],
  );
  await pool.query(
    `UPDATE player_state SET memory_used = memory_used + $2 WHERE account_id = $1`,
    [who.id, qty],
  );
  return row.id;
}

async function addCard(who: Account, cardId: string, qty: number) {
  await pool.query(
    `INSERT INTO amarket_holdings (account_id, card_id, qty, listed_qty)
     VALUES ($1, $2, $3, 0)
     ON CONFLICT (account_id, card_id)
     DO UPDATE SET qty = amarket_holdings.qty + EXCLUDED.qty`,
    [who.id, cardId, qty],
  );
}

async function holding(who: Account, cardId: string) {
  return (
    (await one(
      `SELECT qty, listed_qty FROM amarket_holdings
       WHERE account_id = $1 AND card_id = $2`,
      [who.id, cardId],
    )) ?? { qty: 0, listed_qty: 0 }
  );
}

async function craft(who: Account, type: VirusTypeId = "data_siphon") {
  const subject = `craft-${randomUUID().slice(0, 8)}`;
  await addData(who, VIRUS_CREATE_DATA_COST, subject);
  const status = await post(who, "/api/virus/craft", {
    virusType: type,
    data: [
      { subjectKind: "npc", subjectId: subject, qty: VIRUS_CREATE_DATA_COST },
    ],
  });
  const created = status.crafting.find((item: Body) => item.virusType === type);
  assert(created, "created virus is crafting");
  return created.id as string;
}

async function finishCraft(who: Account, id: string) {
  await pool.query(
    `UPDATE viruses SET craft_ends_at = now() - interval '1 second' WHERE id = $1`,
    [id],
  );
  await get(who, "/api/virus");
}

async function readyVirus(who: Account, type: VirusTypeId = "data_siphon") {
  const id = await craft(who, type);
  await finishCraft(who, id);
  return id;
}

async function sellVirus(from: Account, to: Account, id: string) {
  await post(from, "/api/virus/list-market", { virusId: id, price: 1000 });
  await post(to, "/api/amarket/buy", { listingId: id });
}

async function finishCamouflage(who: Account, id: string) {
  await pool.query(
    `UPDATE viruses SET camouflage_ends_at = now() - interval '1 second' WHERE id = $1`,
    [id],
  );
  return get(who, "/api/virus");
}

async function infectCard(who: Account, id: string, cardId: string) {
  await post(who, "/api/virus/camouflage", {
    virusId: id,
    disguiseKind: "card",
    cardId,
    cardQty: 1,
  });
  await finishCamouflage(who, id);
}

async function infectData(
  who: Account,
  id: string,
  packetId: string,
  dataQty: number,
): Promise<string> {
  await post(who, "/api/virus/camouflage", {
    virusId: id,
    disguiseKind: "data",
    packetId,
    dataQty,
  });
  await finishCamouflage(who, id);
  const row = await one(
    `SELECT id FROM data_packets WHERE infection_virus_id = $1`,
    [id],
  );
  assert(row, "infected data exists");
  return row.id;
}

function hidden(listing: Body) {
  assert(listing, "listing is visible");
  const leaked = Object.keys(listing).filter((key) =>
    /virus|infect|camouflag/i.test(key),
  );
  assert.deepEqual(leaked, []);
}

async function infections(who: Account): Promise<Body[]> {
  return (
    await pool.query(
      `SELECT virus_id, creator_account_id, infector_account_id, virus_type
       FROM virus_infections WHERE victim_account_id = $1 AND active = TRUE
       ORDER BY infected_at`,
      [who.id],
    )
  ).rows;
}

async function expectPayment(
  seller: Account,
  buyer: Account,
  price: number,
  action: () => Promise<unknown>,
) {
  const beforeSeller = await money(seller);
  const beforeBuyer = await money(buyer);
  await action();
  assert.equal(
    await money(seller),
    beforeSeller + bigBlackMarketSellerPayout(price),
  );
  assert.equal(
    await money(buyer),
    beforeBuyer - bigBlackMarketBuyerTotal(price),
  );
}

async function infectedId(virusId: string): Promise<string> {
  const row = await one(
    `SELECT id FROM infected_card_groups WHERE virus_id = $1`,
    [virusId],
  );
  assert(row, "infected card exists");
  return row.id;
}

async function cardView(who: Account, cardId: string): Promise<Body> {
  const status = await get(who, "/api/amarket");
  const card = status.series
    .flatMap((series: Body) => series.cards)
    .find((item: Body) => item.cardId === cardId);
  assert(card, "card is in the album");
  return card;
}

type Channel =
  | "card market"
  | "card mail"
  | "card bounty"
  | "data market"
  | "data mail"
  | "data bounty";

const channels: Channel[] = [
  "card market",
  "card mail",
  "card bounty",
  "data market",
  "data mail",
  "data bounty",
];

const deliveryCard = "yard-yardbirds-05";

/** Seed a ready virus for repeated delivery combinations. */
async function seededVirus(
  creator: Account,
  owner: Account,
  type: VirusTypeId = "slow_hack",
): Promise<string> {
  const row = await one(
    `INSERT INTO viruses (creator_account_id, owner_account_id, virus_type, status)
     VALUES ($1, $2, $3, 'ready') RETURNING id`,
    [creator.id, owner.id, type],
  );
  return row.id;
}

function noInfectionDetails(value: unknown) {
  const text = JSON.stringify(value);
  assert(
    !/"(hasVirus|infected|infectedCardId|infectedCards|infection_active|infection_virus_id)"\s*:\s*(true|"[^"]+"|\[\{)/.test(
      text,
    ),
    `recipient response reveals an infection: ${text}`,
  );
}

async function deliver(
  channel: Channel,
  sender: Account,
  recipient: Account,
  options: {
    creator?: Account;
    clean?: boolean;
    type?: VirusTypeId;
  } = {},
): Promise<string | null> {
  const infected = !options.clean;
  const virusId = infected
    ? await seededVirus(options.creator ?? sender, sender, options.type)
    : null;
  const title = `Delivery ${randomUUID()}`;

  if (channel.startsWith("card")) {
    await addCard(sender, deliveryCard, 1);
    let infectedCardId: string | undefined;
    if (virusId) {
      await infectCard(sender, virusId, deliveryCard);
      infectedCardId = await infectedId(virusId);
    }
    const before = (await holding(recipient, deliveryCard)).qty;
    const selection = infectedCardId ? { infectedCardId } : {};
    if (channel === "card market") {
      const listing = await post(sender, "/api/amarket/list", {
        cardId: deliveryCard,
        qty: 1,
        price: 1000,
        ...selection,
      });
      assert.equal(listing.hasVirus, infected);
      hidden(
        (await get(recipient, "/api/amarket")).listings.find(
          (item: Body) => item.id === listing.id,
        ),
      );
      const bought = await post(recipient, "/api/amarket/buy", {
        listingId: listing.id,
      });
      noInfectionDetails(bought);
    } else if (channel === "card mail") {
      await deliverMail(sender, recipient, title, infected, {
        cardId: deliveryCard,
        cardQty: 1,
        ...selection,
      });
    } else {
      await post(recipient, "/api/amarket/bounty", {
        cardId: deliveryCard,
        qty: 1,
        price: 1000,
      });
      const bounty = await one(
        `SELECT id FROM amarket_card_bounties
         WHERE poster_account_id = $1 AND status = 'active'`,
        [recipient.id],
      );
      const filled = await post(sender, "/api/amarket/bounty/fill", {
        bountyId: bounty.id,
        ...selection,
      });
      noInfectionDetails(filled);
      noInfectionDetails((await get(recipient, "/api/amarket")).bounties);
    }
    assert.equal((await holding(recipient, deliveryCard)).qty, before + 1);
    assert.deepEqual(
      (await cardView(recipient, deliveryCard)).infectedCards,
      [],
    );
    if (virusId) {
      assert.equal(
        await one(`SELECT id FROM infected_card_groups WHERE virus_id = $1`, [
          virusId,
        ]),
        undefined,
      );
    }
    return virusId;
  }

  const subject = recipient.id;
  const packet = await addData(sender, 3);
  await pool.query(
    `UPDATE data_packets SET subject_kind = 'player', subject_id = $2
     WHERE id = $1`,
    [packet, subject],
  );
  const dataId = virusId
    ? await infectData(sender, virusId, packet, 3)
    : packet;
  const receivedQty = async () =>
    Number(
      (
        await one(
          `SELECT COALESCE(SUM(qty), 0)::int AS qty FROM data_packets
           WHERE owner_account_id = $1 AND subject_kind = 'player'
             AND subject_id = $2 AND still_occupies_memory`,
          [recipient.id, subject],
        )
      ).qty,
    );
  const before = await receivedQty();
  if (channel === "data market") {
    const listing = (
      await post(sender, "/api/market/list", {
        packetId: dataId,
        qty: 3,
        price: 1000,
      })
    ).listing;
    assert.equal(listing.hasVirus, infected);
    hidden(
      (await get(recipient, "/api/market")).listings.find(
        (item: Body) => item.id === listing.id,
      ),
    );
    noInfectionDetails(
      await post(recipient, "/api/market/buy-data", { listingId: listing.id }),
    );
  } else if (channel === "data mail") {
    await deliverMail(sender, recipient, title, infected, {
      packetId: dataId,
      dataQty: 3,
    });
  } else {
    const { bounty } = await post(recipient, "/api/market/bounty", {
      subjectKind: "player",
      subjectId: subject,
      qty: 3,
      price: 1000,
    });
    noInfectionDetails(
      await post(sender, "/api/market/bounty/fill", {
        bountyId: bounty.id,
        ...(infected ? { infectedPacketId: dataId } : {}),
      }),
    );
  }
  assert.equal(await receivedQty(), before + 3);
  const received = await get(recipient, "/api/market");
  assert(
    received.listablePackets.every((item: Body) => !item.infected),
    "recipient inventory contains only clean data",
  );
  return virusId;
}

async function deliverMail(
  sender: Account,
  recipient: Account,
  title: string,
  infected: boolean,
  attachment: Record<string, unknown>,
) {
  const sent = await post(sender, "/api/mail/send", {
    toNick: recipient.nick,
    title,
    ...attachment,
  });
  const outgoing = sent.sent.find((item: Body) => item.title === title);
  assert.equal(Boolean(outgoing.attachment.hasVirus), infected);
  const inbox = await get(recipient, "/api/mail");
  const incoming = inbox.inbox.find((item: Body) => item.title === title);
  assert(incoming);
  noInfectionDetails(incoming);
  noInfectionDetails({
    packets: inbox.packets,
    cards: inbox.cards,
    packs: inbox.packs,
    components: inbox.components,
  });
  const read = await post(recipient, "/api/mail/read", {
    messageId: incoming.id,
  });
  noInfectionDetails(read.inbox.find((item: Body) => item.id === incoming.id));
  const downloaded = await post(recipient, "/api/mail/download", {
    messageId: incoming.id,
  });
  const final = downloaded.inbox.find((item: Body) => item.id === incoming.id);
  assert(final.attachmentsDownloadedAt);
  noInfectionDetails(final);
  noInfectionDetails({
    packets: downloaded.packets,
    cards: downloaded.cards,
    packs: downloaded.packs,
    components: downloaded.components,
  });
  assert.equal(final.attachment.virusVisible, false);
  assert.equal(final.attachment.virusId, null);
}

async function shield(
  who: Account,
): Promise<{ ended: boolean; protected: boolean }> {
  const row = await one(
    `SELECT ${NEWBIE_SHIELD_COLUMNS}
     FROM player_state ps JOIN accounts a ON a.id = ps.account_id
     WHERE ps.account_id = $1`,
    [who.id],
  );
  return {
    ended: Boolean(row.newbie_shield_ended),
    protected: isNewbieProtected(newbieShieldInputFromRow(row)).protected,
  };
}

const results: Array<{ name: string; ok: boolean }> = [];

async function test(name: string, run: () => Promise<void>) {
  try {
    await run();
    results.push({ name, ok: true });
    console.log(`PASS ${name}`);
  } catch (error) {
    results.push({ name, ok: false });
    console.error(`FAIL ${name}`);
    console.error(error);
  }
}

async function main() {
  const database = new URL(process.env.DATABASE_URL ?? "");
  assert(
    ["localhost", "127.0.0.1"].includes(database.hostname),
    "run only against a local database",
  );
  passwordHash = await hashPassword("local-virus-test-password");
  await app.register(cookie, { secret: config.sessionSecret });
  await app.register(virusRoutes);
  await app.register(amarketRoutes);
  await app.register(marketRoutes);
  await app.register(mailRoutes);
  await app.ready();

  await test("1. Sale of an uncamouflaged virus", async () => {
    const seller = await makeAccount();
    const buyer = await makeAccount();
    const subject = "craft-sale";
    await addData(seller, VIRUS_CREATE_DATA_COST - 1, subject);
    await post(
      seller,
      "/api/virus/craft",
      {
        virusType: "data_siphon",
        data: [
          {
            subjectKind: "npc",
            subjectId: subject,
            qty: VIRUS_CREATE_DATA_COST - 1,
          },
        ],
      },
      400,
    );
    const id = await craft(seller, "thin_loot");
    assert.equal((await virus(id)).status, "crafting");
    await post(
      seller,
      "/api/virus/list-market",
      { virusId: id, price: 1000 },
      400,
    );
    await post(
      seller,
      "/api/virus/camouflage",
      { virusId: id, disguiseKind: "card", cardId: "yard-yardbirds-01" },
      400,
    );
    await finishCraft(seller, id);
    assert.equal((await virus(id)).status, "ready");
    const remaining = await one(
      `SELECT COALESCE(SUM(qty), 0)::int AS qty FROM data_packets
       WHERE owner_account_id = $1 AND still_occupies_memory`,
      [seller.id],
    );
    assert.equal(remaining.qty, VIRUS_CREATE_DATA_COST - 1);

    await post(seller, "/api/market/lock", {
      kind: "virus",
      virusId: id,
      locked: true,
    });
    assert.equal(
      (await get(seller, "/api/virus")).inventory.find(
        (item: Body) => item.id === id,
      ).locked,
      true,
    );
    await post(
      seller,
      "/api/virus/list-market",
      { virusId: id, price: 1000 },
      409,
    );
    await post(
      seller,
      "/api/virus/camouflage",
      { virusId: id, disguiseKind: "card", cardId: "yard-yardbirds-01" },
      409,
    );
    await post(seller, "/api/market/lock", {
      kind: "virus",
      virusId: id,
      locked: false,
    });

    await post(seller, "/api/virus/list-market", { virusId: id, price: 1000 });
    await post(
      seller,
      "/api/virus/camouflage",
      { virusId: id, disguiseKind: "card", cardId: "yard-yardbirds-01" },
      400,
    );
    await post(seller, "/api/amarket/buy", { listingId: id }, 400);
    await post(seller, "/api/amarket/cancel", { listingId: id });
    assert.equal((await virus(id)).status, "ready");

    await post(seller, "/api/virus/list-market", { virusId: id, price: 1000 });
    await pool.query(
      `UPDATE viruses SET listing_expires_at = now() - interval '1 second' WHERE id = $1`,
      [id],
    );
    await get(seller, "/api/virus");
    assert.equal((await virus(id)).status, "ready");

    await post(seller, "/api/virus/list-market", { virusId: id, price: 1000 });
    assert(
      (await get(buyer, "/api/amarket")).listings.some(
        (item: Body) => item.id === id && item.listingKind === "virus",
      ),
    );
    await expectPayment(seller, buyer, 1000, () =>
      post(buyer, "/api/amarket/buy", { listingId: id }),
    );
    const bought = await virus(id);
    assert.equal(bought.owner_account_id, buyer.id);
    assert.equal(bought.creator_account_id, seller.id);
    assert.equal(bought.status, "ready");
    assert.equal((await infections(buyer)).length, 0);
    assert(
      !(await get(seller, "/api/virus")).inventory.some(
        (item: Body) => item.id === id,
      ),
    );
    assert(
      (await get(buyer, "/api/virus")).inventory.some(
        (item: Body) => item.id === id && item.status === "ready",
      ),
    );
    await post(
      seller,
      "/api/virus/list-market",
      { virusId: id, price: 1000 },
      404,
    );
    const third = await makeAccount();
    await post(third, "/api/amarket/buy", { listingId: id }, 404);
    await sellVirus(buyer, third, id);
    assert.equal((await virus(id)).owner_account_id, third.id);
  });

  for (const purchased of [false, true]) {
    await test(
      purchased
        ? "2. Camouflage of a purchased virus"
        : "3. Camouflage of a created virus",
      async () => {
        const creator = await makeAccount();
        const owner = purchased ? await makeAccount() : creator;
        const card = "yard-yardbirds-01";
        await addCard(owner, card, 2);
        const cardVirus = await readyVirus(creator, "slow_hack");
        const dataVirus = await readyVirus(creator, "dull_hack");
        if (purchased) {
          await sellVirus(creator, owner, cardVirus);
          await sellVirus(creator, owner, dataVirus);
          await post(
            creator,
            "/api/virus/camouflage",
            { virusId: cardVirus, disguiseKind: "card", cardId: card },
            404,
          );
        }
        const before = await money(owner);
        await post(
          owner,
          "/api/virus/camouflage",
          {
            virusId: cardVirus,
            disguiseKind: "card",
            cardId: card,
            cardQty: 2,
          },
          400,
        );
        assert.equal(await money(owner), before);
        await post(owner, "/api/virus/camouflage", {
          virusId: cardVirus,
          disguiseKind: "card",
          cardId: card,
          cardQty: 1,
        });
        assert.equal(await money(owner), before - VIRUS_CAMOUFLAGE_COST);
        assert.equal((await virus(cardVirus)).status, "camouflaging");
        assert.deepEqual(await holding(owner, card), { qty: 2, listed_qty: 1 });
        await post(
          owner,
          "/api/virus/list-market",
          { virusId: cardVirus, price: 1000 },
          400,
        );
        const during = (await get(owner, "/api/virus")).inventory.find(
          (item: Body) => item.id === cardVirus,
        );
        assert.equal(during.status, "camouflaging");
        assert.equal(during.disguiseKind, "card");
        assert.equal(during.disguiseCardId, card);
        await finishCamouflage(owner, cardVirus);
        assert.equal((await virus(cardVirus)).status, "consumed");
        assert.deepEqual(await holding(owner, card), { qty: 2, listed_qty: 0 });
        const group = await one(
          `SELECT * FROM infected_card_groups WHERE virus_id = $1`,
          [cardVirus],
        );
        assert.equal(group.qty, 1);
        assert.equal(group.account_id, owner.id);
        assert.equal(group.camouflager_account_id, owner.id);
        assert.equal(group.creator_account_id, creator.id);

        const packet = await addData(owner, 5);
        const infected = await infectData(owner, dataVirus, packet, 3);
        const data = await one(`SELECT * FROM data_packets WHERE id = $1`, [
          infected,
        ]);
        assert.equal(data.qty, 3);
        assert.equal(data.infection_active, true);
        assert.equal(data.infection_camouflager_account_id, owner.id);
        assert.equal(
          (await one(`SELECT qty FROM data_packets WHERE id = $1`, [packet]))
            .qty,
          2,
        );
        assert.equal(await money(owner), before - 2 * VIRUS_CAMOUFLAGE_COST);
        const status = await get(owner, "/api/virus");
        assert.equal(status.inventory.length, 0);
        assert.equal(status.infectedObjects.length, 2);
        assert.equal((await infections(owner)).length, 0);
        await post(
          owner,
          "/api/virus/list-market",
          { virusId: cardVirus, price: 1000 },
          400,
        );

        const poor = await makeAccount();
        const poorVirus = await readyVirus(poor);
        await addCard(poor, card, 1);
        await pool.query(
          `UPDATE player_state SET money = 0 WHERE account_id = $1`,
          [poor.id],
        );
        await post(
          poor,
          "/api/virus/camouflage",
          { virusId: poorVirus, disguiseKind: "card", cardId: card },
          400,
        );
        assert.equal((await virus(poorVirus)).status, "ready");
        assert.deepEqual(await holding(poor, card), { qty: 1, listed_qty: 0 });
      },
    );
  }

  await test("4. Sale of an infected card chosen by the player", async () => {
    const creator = await makeAccount();
    const seller = await makeAccount();
    const buyer = await makeAccount();
    const card = "yard-yardbirds-02";
    await addCard(seller, card, 4);
    const id = await readyVirus(creator, "cash_siphon");
    await sellVirus(creator, seller, id);
    await infectCard(seller, id, card);
    const infectedCardId = await infectedId(id);
    const otherVirus = await readyVirus(seller, "thin_loot");
    await infectCard(seller, otherVirus, card);
    const otherCardId = await infectedId(otherVirus);
    const inventory = await cardView(seller, card);
    assert.equal(inventory.cleanQty, 2);
    assert.deepEqual(
      new Set(inventory.infectedCards.map((item: Body) => item.id)),
      new Set([infectedCardId, otherCardId]),
    );
    const cleanListing = await post(seller, "/api/amarket/list", {
      cardId: card,
      qty: 2,
      price: 1000,
    });
    assert.equal(cleanListing.hasVirus, false);
    await post(seller, "/api/amarket/cancel", { listingId: cleanListing.id });
    await post(
      seller,
      "/api/amarket/list",
      { cardId: card, qty: 2, price: 1000, infectedCardId },
      400,
    );
    await post(
      buyer,
      "/api/amarket/list",
      { cardId: card, qty: 1, price: 1000, infectedCardId },
      400,
    );

    await post(seller, "/api/market/lock", {
      kind: "card",
      cardId: card,
      locked: true,
    });
    await post(
      seller,
      "/api/amarket/list",
      { cardId: card, qty: 1, price: 1000, infectedCardId },
      409,
    );
    await post(seller, "/api/market/lock", {
      kind: "card",
      cardId: card,
      locked: false,
    });

    const first = await post(seller, "/api/amarket/list", {
      cardId: card,
      qty: 1,
      price: 1000,
      infectedCardId,
    });
    assert.equal(first.hasVirus, true);
    await post(seller, "/api/amarket/cancel", { listingId: first.id });
    assert.equal(
      (
        await one(
          `SELECT listing_id FROM infected_card_groups WHERE virus_id = $1`,
          [id],
        )
      ).listing_id,
      null,
    );

    const expiring = await post(seller, "/api/amarket/list", {
      cardId: card,
      qty: 1,
      price: 1000,
      infectedCardId,
    });
    await pool.query(
      `UPDATE amarket_card_listings SET expires_at = now() - interval '1 second'
       WHERE id = $1`,
      [expiring.id],
    );
    const afterExpiry = await cardView(seller, card);
    assert.equal(afterExpiry.cleanAvailableQty, 2);
    assert(
      afterExpiry.infectedCards.every((item: Body) => !item.listed),
      "expired infected card returns to inventory",
    );

    const listing = await post(seller, "/api/amarket/list", {
      cardId: card,
      qty: 1,
      price: 1000,
      infectedCardId,
    });
    assert.equal(listing.hasVirus, true);
    hidden(
      (await get(buyer, "/api/amarket")).listings.find(
        (item: Body) => item.id === listing.id,
      ),
    );
    await expectPayment(seller, buyer, 1000, () =>
      post(buyer, "/api/amarket/buy", { listingId: listing.id }),
    );
    assert.deepEqual(await holding(seller, card), { qty: 3, listed_qty: 0 });
    const sellerAfter = await cardView(seller, card);
    assert.equal(sellerAfter.cleanQty, 2);
    assert.deepEqual(
      sellerAfter.infectedCards.map((item: Body) => item.id),
      [otherCardId],
    );
    const buyerAfter = await cardView(buyer, card);
    assert.equal(buyerAfter.cleanQty, 1);
    assert.deepEqual(buyerAfter.infectedCards, []);
    assert.deepEqual(await holding(buyer, card), { qty: 1, listed_qty: 0 });
    assert.deepEqual(await infections(buyer), [
      {
        virus_id: id,
        creator_account_id: creator.id,
        infector_account_id: seller.id,
        virus_type: "cash_siphon",
      },
    ]);
    assert.equal(
      await one(`SELECT id FROM infected_card_groups WHERE virus_id = $1`, [
        id,
      ]),
      undefined,
    );
  });

  await test("5. Sale of infected data", async () => {
    const seller = await makeAccount();
    const buyer = await makeAccount();
    const subject = `data-${randomUUID().slice(0, 8)}`;
    const packet = await addData(seller, 5, subject);
    const id = await readyVirus(seller, "data_siphon");
    const infected = await infectData(seller, id, packet, 3);

    await post(
      seller,
      "/api/market/list",
      { packetId: infected, qty: 2, price: 1000 },
      400,
    );
    await post(
      seller,
      "/api/market/sell-npc",
      { packetId: infected, qty: 2 },
      400,
    );
    const clean = (
      await post(seller, "/api/market/list", {
        subjectKind: "npc",
        subjectId: subject,
        qty: 2,
        price: 1000,
      })
    ).listing;
    assert.equal(clean.hasVirus, false);
    await post(seller, "/api/market/cancel", { listingId: clean.id });

    const first = (
      await post(seller, "/api/market/list", {
        packetId: infected,
        qty: 3,
        price: 1000,
      })
    ).listing;
    assert.equal(first.hasVirus, true);
    await post(
      seller,
      "/api/market/list",
      { packetId: infected, qty: 3, price: 1000 },
      409,
    );
    await post(seller, "/api/market/cancel", { listingId: first.id });

    const listing = (
      await post(seller, "/api/market/list", {
        packetId: infected,
        qty: 3,
        price: 1000,
      })
    ).listing;
    hidden(
      (await get(buyer, "/api/market")).listings.find(
        (item: Body) => item.id === listing.id,
      ),
    );
    await expectPayment(seller, buyer, 1000, () =>
      post(buyer, "/api/market/buy-data", { listingId: listing.id }),
    );
    const received = await one(
      `SELECT qty, infection_active FROM data_packets
       WHERE owner_account_id = $1 AND subject_id = $2 AND still_occupies_memory`,
      [buyer.id, subject],
    );
    assert.deepEqual(received, { qty: 3, infection_active: false });
    assert.deepEqual(await infections(buyer), [
      {
        virus_id: id,
        creator_account_id: seller.id,
        infector_account_id: seller.id,
        virus_type: "data_siphon",
      },
    ]);

    const npcPacket = await addData(seller, 4);
    const npcVirus = await readyVirus(seller, "thin_loot");
    const npcInfected = await infectData(seller, npcVirus, npcPacket, 4);
    const before = await money(seller);
    await post(seller, "/api/market/sell-npc", {
      packetId: npcInfected,
      qty: 4,
    });
    assert.equal(await money(seller), before + npcSalePrice(4));
    const sold = await one(
      `SELECT still_occupies_memory FROM data_packets WHERE id = $1`,
      [npcInfected],
    );
    assert(!sold || sold.still_occupies_memory === false);
  });

  await test("6. Listed virus cannot be camouflaged until the listing is cancelled", async () => {
    const seller = await makeAccount();
    const id = await readyVirus(seller, "data_siphon");
    await craft(seller, "dull_hack");
    await post(seller, "/api/virus/list-market", { virusId: id, price: 1000 });
    const status = await get(seller, "/api/virus");
    assert.equal(status.inventory.length, 1);
    assert.equal(status.inventory[0].status, "listed_market");
    assert.equal(status.crafting.length, 1);
    const packet = await addData(seller, 2);
    const rejected = await post(
      seller,
      "/api/virus/camouflage",
      { virusId: id, disguiseKind: "data", packetId: packet, dataQty: 2 },
      400,
    );
    assert.equal(rejected.error, "This virus cannot be camouflaged now");
    await post(seller, "/api/amarket/cancel", { listingId: id });
    await infectData(seller, id, packet, 2);
    assert.equal((await virus(id)).status, "consumed");
  });

  await test("7. Mail and Bounty transfer the card chosen by the player", async () => {
    const seller = await makeAccount();
    const recipient = await makeAccount();
    const stranger = await makeAccount();
    const card = "yard-yardbirds-06";
    await addCard(seller, card, 5);
    const firstVirus = await readyVirus(seller, "slow_hack");
    const secondVirus = await readyVirus(seller, "dull_hack");
    await infectCard(seller, firstVirus, card);
    await infectCard(seller, secondVirus, card);
    const first = await infectedId(firstVirus);
    const second = await infectedId(secondVirus);

    const mailStatus = await get(seller, "/api/mail");
    assert.deepEqual(
      mailStatus.cards.map((item: Body) => ({
        qty: item.availableQty,
        infected: Boolean(item.infected),
        group: item.groupId ?? null,
      })),
      [
        { qty: 3, infected: false, group: null },
        { qty: 1, infected: true, group: first },
        { qty: 1, infected: true, group: second },
      ],
    );

    await post(
      seller,
      "/api/mail/send",
      {
        toNick: recipient.nick,
        title: "Too many",
        cardId: card,
        cardQty: 2,
        infectedCardId: second,
      },
      400,
    );
    await addCard(stranger, card, 1);
    await post(
      stranger,
      "/api/mail/send",
      {
        toNick: recipient.nick,
        title: "Foreign card",
        cardId: card,
        cardQty: 1,
        infectedCardId: second,
      },
      400,
    );
    await post(
      seller,
      "/api/mail/send",
      {
        toNick: recipient.nick,
        title: "Wrong card",
        cardId: "yard-yardbirds-07",
        cardQty: 1,
        infectedCardId: second,
      },
      400,
    );

    await deliverMail(seller, recipient, "Clean mail", false, {
      cardId: card,
      cardQty: 1,
    });
    await deliverMail(seller, recipient, "Chosen infected mail", true, {
      cardId: card,
      cardQty: 1,
      infectedCardId: second,
    });
    assert.deepEqual(
      (await infections(recipient)).map((item) => item.virus_id),
      [secondVirus],
    );
    assert.equal((await cardView(seller, card)).cleanQty, 2);

    const createBounty = async (qty: number) => {
      await post(recipient, "/api/amarket/bounty", {
        cardId: card,
        qty,
        price: 1000,
      });
      return (
        await one(
          `SELECT id FROM amarket_card_bounties
           WHERE poster_account_id = $1 AND status = 'active'`,
          [recipient.id],
        )
      ).id as string;
    };
    const multiple = await createBounty(2);
    await post(
      seller,
      "/api/amarket/bounty/fill",
      { bountyId: multiple, infectedCardId: first },
      400,
    );
    await post(seller, "/api/amarket/bounty/fill", { bountyId: multiple });
    assert.equal((await cardView(seller, card)).cleanQty, 0);

    const single = await createBounty(1);
    await post(
      seller,
      "/api/amarket/list",
      {
        cardId: card,
        qty: 1,
        price: 1000,
      },
      400,
    );
    await post(
      seller,
      "/api/mail/send",
      { toNick: recipient.nick, title: "No clean cards", cardId: card },
      400,
    );
    await post(seller, "/api/amarket/bounty/fill", { bountyId: single }, 400);
    assert.equal(await infectedId(firstVirus), first);
    await post(seller, "/api/amarket/bounty/fill", {
      bountyId: single,
      infectedCardId: first,
    });
    assert.deepEqual(
      (await infections(recipient)).map((item) => item.virus_id),
      [secondVirus, firstVirus],
    );
    assert.equal((await holding(seller, card)).qty, 0);
    const received = await cardView(recipient, card);
    assert.equal(received.cleanQty, 5);
    assert.deepEqual(received.infectedCards, []);
  });

  await test("8. Mail and Bounty transfer the data chosen by the player", async () => {
    const sender = await makeAccount();
    const recipient = await makeAccount();
    const clean = await addData(sender, 3);
    const packet = await addData(sender, 3);
    for (const id of [clean, packet]) {
      await pool.query(
        `UPDATE data_packets SET subject_kind = 'player', subject_id = $2 WHERE id = $1`,
        [id, recipient.id],
      );
    }
    const virusId = await readyVirus(sender, "data_siphon");
    const infected = await infectData(sender, virusId, packet, 3);
    const createBounty = async () =>
      (
        await post(recipient, "/api/market/bounty", {
          subjectKind: "player",
          subjectId: recipient.id,
          qty: 3,
          price: 1000,
        })
      ).bounty.id as string;
    const bountyId = await createBounty();
    await post(
      sender,
      "/api/market/bounty/fill",
      { bountyId, infectedPacketId: clean },
      400,
    );
    await post(sender, "/api/market/bounty/fill", {
      bountyId,
      infectedPacketId: infected,
    });
    assert.equal((await infections(recipient)).length, 1);
    assert.equal(
      (await one(`SELECT qty FROM data_packets WHERE id = $1`, [clean])).qty,
      3,
    );

    const nextPacket = await addData(sender, 3);
    await pool.query(
      `UPDATE data_packets SET subject_kind = 'player', subject_id = $2 WHERE id = $1`,
      [nextPacket, recipient.id],
    );
    const nextVirus = await seededVirus(sender, sender, "thin_loot");
    const nextInfected = await infectData(sender, nextVirus, nextPacket, 3);
    await deliverMail(sender, recipient, "Clean data", false, {
      dataSubjectKind: "player",
      dataSubjectId: recipient.id,
      dataQty: 3,
    });
    await post(
      sender,
      "/api/mail/send",
      {
        toNick: recipient.nick,
        title: "No clean data",
        dataSubjectKind: "player",
        dataSubjectId: recipient.id,
        dataQty: 3,
      },
      400,
    );
    await deliverMail(sender, recipient, "Infected data", true, {
      packetId: nextInfected,
      dataQty: 3,
    });
    assert.equal((await infections(recipient)).length, 2);
  });

  for (const channel of channels) {
    await test(`9. Protected newbie receives the object and is infected: ${channel}`, async () => {
      const sender = await makeAccount();
      const newbie = await makeAccount(true);
      assert.deepEqual(await shield(newbie), { ended: false, protected: true });
      const id = await deliver(channel, sender, newbie);
      assert.deepEqual(
        (await infections(newbie)).map((item) => item.virus_id),
        [id],
      );
      assert.deepEqual(await shield(newbie), { ended: false, protected: true });
      const notifications = (
        await pool.query(
          `SELECT title, body FROM os_notifications WHERE account_id = $1`,
          [newbie.id],
        )
      ).rows;
      assert(!/infected|virus/i.test(JSON.stringify(notifications)));
    });

    await test(`10. Original creator receives a virus camouflaged by another player: ${channel}`, async () => {
      const creator = await makeAccount();
      const sender = await makeAccount();
      const id = await deliver(channel, sender, creator, { creator });
      assert.deepEqual(await infections(creator), [
        {
          virus_id: id,
          creator_account_id: creator.id,
          infector_account_id: sender.id,
          virus_type: "slow_hack",
        },
      ]);
    });

    await test(`11. Second virus depends on the player who camouflaged it: ${channel}`, async () => {
      const creator = await makeAccount();
      const firstSender = await makeAccount();
      const secondSender = await makeAccount();
      const recipient = await makeAccount();
      const first = await deliver(channel, firstSender, recipient, { creator });

      // The same camouflager cannot add another virus of this type.
      await deliver(channel, firstSender, recipient, {
        creator: secondSender,
      });
      assert.deepEqual(
        (await infections(recipient)).map((item) => item.virus_id),
        [first],
      );

      // A different camouflager adds one, even for the same original creator.
      const second = await deliver(channel, secondSender, recipient, {
        creator,
      });
      assert.deepEqual(
        (await infections(recipient)).map((item) => [
          item.virus_id,
          item.infector_account_id,
        ]),
        [
          [first, firstSender.id],
          [second, secondSender.id],
        ],
      );
    });
  }

  await test("12. Mail transfers a virus that is not camouflaged", async () => {
    const sender = await makeAccount();
    const recipient = await makeAccount();
    const id = await readyVirus(sender, "thin_loot");
    await post(sender, "/api/mail/send", {
      toNick: recipient.nick,
      title: "Virus",
      virusId: id,
    });
    assert.equal((await virus(id)).status, "in_mail");
    const message = (await get(recipient, "/api/mail")).inbox[0];
    await markMailRead(recipient.id, message.id);
    await downloadMailAttachments(recipient.id, message.id);
    assert.equal((await virus(id)).owner_account_id, recipient.id);
    assert.equal((await virus(id)).status, "ready");
    assert.deepEqual(await infections(recipient), []);
  });

  await test("13. Mail preserves infections when sending infected data and an infected card together", async () => {
    const sender = await makeAccount();
    const recipient = await makeAccount();
    const card = "yard-yardbirds-04";
    await addCard(sender, card, 1);
    const cardVirus = await seededVirus(sender, sender, "slow_hack");
    await infectCard(sender, cardVirus, card);
    const packet = await addData(sender, 2);
    const dataVirus = await seededVirus(sender, sender, "dull_hack");
    const infectedData = await infectData(sender, dataVirus, packet, 2);
    await deliverMail(sender, recipient, "Two infected objects", true, {
      packetId: infectedData,
      dataQty: 2,
      cardId: card,
      cardQty: 1,
      infectedCardId: await infectedId(cardVirus),
    });
    assert.deepEqual(
      new Set((await infections(recipient)).map((item) => item.virus_id)),
      new Set([cardVirus, dataVirus]),
    );
  });

  for (const channel of channels) {
    await test(`14. Newbie whose protection expired by age receives the virus: ${channel}`, async () => {
      const sender = await makeAccount();
      const newbie = await makeAccount(true);
      await pool.query(
        `UPDATE accounts SET created_at = now() - interval '20 days' WHERE id = $1`,
        [newbie.id],
      );
      const started = Date.now();
      const id = await deliver(channel, sender, newbie);
      assert(Date.now() - started < 10_000, "delivery does not wait for a lock");
      assert.deepEqual(
        (await infections(newbie)).map((item) => item.virus_id),
        [id],
      );
      assert.equal((await shield(newbie)).ended, true);
    });

    if (channel.startsWith("data")) {
      await test(`14. Newbie reaching 50 data receives the virus and keeps the shield: ${channel}`, async () => {
        const sender = await makeAccount();
        const newbie = await makeAccount(true);
        await addData(newbie, 49);
        assert.equal((await shield(newbie)).protected, true);
        const started = Date.now();
        const id = await deliver(channel, sender, newbie);
        assert(Date.now() - started < 10_000, "delivery does not wait for a lock");
        assert.deepEqual(
          (await infections(newbie)).map((item) => item.virus_id),
          [id],
        );
        assert.deepEqual(await shield(newbie), {
          ended: false,
          protected: true,
        });
      });
    }
  }

  await test("14. Infected card mailed with 60 data infects the newbie, who keeps the shield", async () => {
    const sender = await makeAccount();
    const newbie = await makeAccount(true);
    await addCard(sender, deliveryCard, 1);
    const id = await seededVirus(sender, sender);
    await infectCard(sender, id, deliveryCard);
    const data = await addData(sender, 60);
    await deliverMail(sender, newbie, "Card and data", true, {
      cardId: deliveryCard,
      cardQty: 1,
      infectedCardId: await infectedId(id),
      packetId: data,
      dataQty: 60,
    });
    assert.deepEqual(
      (await infections(newbie)).map((item) => item.virus_id),
      [id],
    );
    assert.deepEqual(await shield(newbie), { ended: false, protected: true });
  });

  await test("15. Migration closes duplicate infections before creating the unique index", async () => {
    const victim = await makeAccount();
    const creator1 = await makeAccount();
    const creator2 = await makeAccount();
    const creator3 = await makeAccount();
    const camouflager = await makeAccount();
    const sql = await readFile(
      new URL(
        "../db/migrations/104_virus_infection_by_camouflager.sql",
        import.meta.url,
      ),
      "utf8",
    );
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `DROP INDEX virus_infections_one_per_infector_type_uidx`,
      );
      const insert = async (
        creator: Account,
        infector: Account,
        type: VirusTypeId,
        minutes: number,
      ) =>
        (
          await client.query<{ id: string }>(
            `INSERT INTO virus_infections
               (creator_account_id, infector_account_id, victim_account_id,
                virus_type, infected_at)
             VALUES ($1, $2, $3, $4, now() - ($5::int * interval '1 minute'))
             RETURNING id`,
            [creator.id, infector.id, victim.id, type, minutes],
          )
        ).rows[0]!.id;
      const first = await insert(creator1, camouflager, "slow_hack", 30);
      const second = await insert(creator2, camouflager, "slow_hack", 20);
      const third = await insert(creator3, camouflager, "slow_hack", 10);
      const otherCamouflager = await insert(
        creator1,
        creator1,
        "slow_hack",
        5,
      );
      const otherType = await insert(creator1, camouflager, "dull_hack", 5);

      await client.query(sql);

      const { rows } = await client.query<{
        id: string;
        active: boolean;
        removed_at: Date | null;
      }>(
        `SELECT id, active, removed_at FROM virus_infections
         WHERE victim_account_id = $1`,
        [victim.id],
      );
      assert.equal(rows.length, 5);
      assert.deepEqual(
        new Set(rows.filter((row) => row.active).map((row) => row.id)),
        new Set([first, otherCamouflager, otherType]),
      );
      for (const id of [second, third]) {
        const row = rows.find((item) => item.id === id)!;
        assert.equal(row.active, false);
        assert(row.removed_at);
      }
      const index = await client.query(
        `SELECT 1 FROM pg_indexes
         WHERE indexname = 'virus_infections_one_per_infector_type_uidx'`,
      );
      assert.equal(index.rowCount, 1);
    } finally {
      await client.query("ROLLBACK");
      client.release();
    }
  });

  for (const mode of [
    "free",
    "listed",
    "camouflaging",
    "mixed",
    "mixed listed",
  ] as const) {
    await test(`16. Series prize leaves no ghost infected card: ${mode}`, async () => {
      const owner = await makeAccount();
      const buyer = await makeAccount();
      const ids = AMARKET_SERIES[0]!.cards.map((card) => card.id);
      const first = ids[0]!;
      for (const id of ids.slice(1)) await addCard(owner, id, 1);
      await addCard(owner, first, mode.startsWith("mixed") ? 2 : 1);
      const id = await seededVirus(owner, owner);
      let infectedListing: string | null = null;
      if (mode === "camouflaging") {
        await post(owner, "/api/virus/camouflage", {
          virusId: id,
          disguiseKind: "card",
          cardId: first,
          cardQty: 1,
        });
      } else {
        await infectCard(owner, id, first);
        if (mode === "listed" || mode === "mixed listed") {
          infectedListing = (
            await post(owner, "/api/amarket/list", {
              cardId: first,
              qty: 1,
              price: 1000,
              infectedCardId: await infectedId(id),
            })
          ).id;
        }
        if (mode === "mixed listed") {
          await post(owner, "/api/amarket/list", {
            cardId: first,
            qty: 1,
            price: 1100,
          });
        }
      }

      const prizes = await claimAmarketCompletedSeries(owner.id);
      assert.equal(prizes.length, 1);
      await finishCamouflage(owner, id);

      if (mode.startsWith("mixed")) {
        assert.equal((await holding(owner, first)).qty, 1);
        assert(await infectedId(id), "the infected copy remains");
        if (infectedListing) {
          assert.equal(
            (
              await one(
                `SELECT status FROM amarket_card_listings WHERE id = $1`,
                [infectedListing],
              )
            ).status,
            "active",
          );
        }
        return;
      }

      assert.deepEqual(await holding(owner, first), { qty: 0, listed_qty: 0 });
      assert.deepEqual((await cardView(owner, first)).infectedCards, []);
      if (infectedListing) {
        assert.equal(
          (
            await one(
              `SELECT status FROM amarket_card_listings WHERE id = $1`,
              [infectedListing],
            )
          ).status,
          "cancelled",
        );
      }
      if (mode === "camouflaging") {
        assert.equal((await virus(id)).status, "consumed");
      }

      await addCard(owner, first, 1);
      const clean = await cardView(owner, first);
      assert.deepEqual(clean.infectedCards, []);
      assert.equal(clean.cleanAvailableQty, 1);
      const listing = await post(owner, "/api/amarket/list", {
        cardId: first,
        qty: 1,
        price: 1000,
      });
      assert.equal(listing.hasVirus, false);
      await post(buyer, "/api/amarket/buy", { listingId: listing.id });
      assert.deepEqual(await infections(buyer), []);
    });
  }

  await test("17. A second camouflage on the same card or data is rejected", async () => {
    const owner = await makeAccount();
    await addCard(owner, deliveryCard, 1);
    const cardVirus = await seededVirus(owner, owner);
    await infectCard(owner, cardVirus, deliveryCard);
    const packet = await addData(owner, 5);
    const dataVirus = await seededVirus(owner, owner);
    const infectedData = await infectData(owner, dataVirus, packet, 5);
    const second = await seededVirus(owner, owner, "dull_hack");
    const before = await money(owner);

    await post(
      owner,
      "/api/virus/camouflage",
      {
        virusId: second,
        disguiseKind: "card",
        cardId: deliveryCard,
        cardQty: 1,
      },
      400,
    );
    for (const dataQty of [5, 2]) {
      await post(
        owner,
        "/api/virus/camouflage",
        {
          virusId: second,
          disguiseKind: "data",
          packetId: infectedData,
          dataQty,
        },
        400,
      );
    }
    assert.equal(await money(owner), before);
    assert.equal((await virus(second)).status, "ready");
    assert.equal((await cardView(owner, deliveryCard)).infectedCards.length, 1);
    const data = await one(
      `SELECT qty, infection_virus_id FROM data_packets WHERE id = $1`,
      [infectedData],
    );
    assert.deepEqual(data, { qty: 5, infection_virus_id: dataVirus });

    // Another clean copy can still be camouflaged.
    await addCard(owner, deliveryCard, 1);
    await infectCard(owner, second, deliveryCard);
    assert.equal((await cardView(owner, deliveryCard)).infectedCards.length, 2);
  });

  await test("18. Data being camouflaged cannot be sold and listed data cannot be camouflaged", async () => {
    const owner = await makeAccount();
    const recipient = await makeAccount();
    const subject = `camo-${randomUUID().slice(0, 8)}`;
    const packet = await addData(owner, 10, subject);
    const id = await seededVirus(owner, owner);
    await post(owner, "/api/virus/camouflage", {
      virusId: id,
      disguiseKind: "data",
      packetId: packet,
      dataQty: 10,
    });
    const before = await money(owner);
    const view = (await get(owner, "/api/market")).listablePackets.find(
      (item: Body) => item.id === packet,
    );
    assert.equal(view.camouflaging, true);
    assert.equal(view.usableForScamSale, false);
    assert.equal(view.npcSaleQuote, 0);

    await post(
      owner,
      "/api/market/list",
      { packetId: packet, qty: 10, price: 1000 },
      400,
    );
    await post(
      owner,
      "/api/market/list",
      { packetId: packet, qty: 3, price: 1000 },
      400,
    );
    await post(owner, "/api/market/sell-npc", { packetId: packet }, 400);
    await post(
      owner,
      "/api/market/sell-npc",
      { subjectKind: "npc", subjectId: subject, qty: 10 },
      404,
    );
    await post(
      owner,
      "/api/market/sell-npc-batch",
      {
        lines: [
          { subjectKind: "npc", subjectId: subject, qty: 10, packetId: packet },
        ],
      },
      404,
    );
    assert.equal(await money(owner), before);
    await finishCamouflage(owner, id);
    assert.equal(
      (
        await one(
          `SELECT infection_virus_id FROM data_packets WHERE id = $1`,
          [packet],
        )
      ).infection_virus_id,
      id,
    );

    const listedPacket = await addData(owner, 6);
    const listing = (
      await post(owner, "/api/market/list", {
        packetId: listedPacket,
        qty: 6,
        price: 1000,
      })
    ).listing;
    const second = await seededVirus(owner, owner);
    const offered = (await get(owner, "/api/virus")).packets;
    assert(!offered.some((item: Body) => item.id === listedPacket));
    const beforeCamouflage = await money(owner);
    await post(
      owner,
      "/api/virus/camouflage",
      {
        virusId: second,
        disguiseKind: "data",
        packetId: listedPacket,
        dataQty: 6,
      },
      400,
    );
    assert.equal(await money(owner), beforeCamouflage);
    assert.equal((await virus(second)).status, "ready");

    // Listed data cannot be mailed until the listing is cancelled.
    const listedSubject = (
      await one(`SELECT subject_id FROM data_packets WHERE id = $1`, [
        listedPacket,
      ])
    ).subject_id;
    await post(
      owner,
      "/api/mail/send",
      {
        toNick: recipient.nick,
        title: "Listed data",
        packetId: listedPacket,
        dataQty: 6,
      },
      409,
    );
    await post(
      owner,
      "/api/mail/send",
      {
        toNick: recipient.nick,
        title: "Listed data",
        dataSubjectKind: "npc",
        dataSubjectId: listedSubject,
        dataQty: 6,
      },
      400,
    );
    const mailPackets = (await get(owner, "/api/mail")).packets;
    assert(
      !mailPackets.some((item: Body) => item.subjectId === listedSubject),
    );
    assert.equal(
      (
        await one(`SELECT status FROM market_listings WHERE id = $1`, [
          listing.id,
        ])
      ).status,
      "active",
    );

    await post(owner, "/api/market/cancel", { listingId: listing.id });
    await infectData(owner, second, listedPacket, 6);
    const infectedListing = (
      await post(owner, "/api/market/list", {
        packetId: listedPacket,
        qty: 6,
        price: 1000,
      })
    ).listing;
    await post(
      owner,
      "/api/mail/send",
      {
        toNick: recipient.nick,
        title: "Listed infected data",
        packetId: listedPacket,
        dataQty: 6,
      },
      409,
    );
    assert(
      !(await get(owner, "/api/mail")).packets.some(
        (item: Body) => item.packetId === listedPacket,
      ),
    );
    await post(owner, "/api/market/cancel", {
      listingId: infectedListing.id,
    });
    await deliverMail(owner, recipient, "Cancelled listing", true, {
      packetId: listedPacket,
      dataQty: 6,
    });
    assert.equal((await infections(recipient)).length, 1);
  });

  await test("19. Scam counts and uses only clean data", async () => {
    const cases: Array<{
      clean: number;
      infected: number;
      want?: number;
      used: number;
    }> = [
      { clean: 10, infected: 5, want: 15, used: 0 },
      { clean: 10, infected: 5, used: 10 },
      { clean: 3, infected: 5, want: 5, used: 0 },
      { clean: 3, infected: 5, used: 3 },
      { clean: 0, infected: 5, want: 5, used: 0 },
    ];
    for (const item of cases) {
      const owner = await makeAccount();
      const target = await makeAccount();
      const make = async (qty: number) => {
        const packet = await addData(owner, qty);
        await pool.query(
          `UPDATE data_packets SET subject_kind = 'player', subject_id = $2
           WHERE id = $1`,
          [packet, target.id],
        );
        return packet;
      };
      const infectedPacket = await make(item.infected);
      const id = await seededVirus(owner, owner);
      await infectData(owner, id, infectedPacket, item.infected);
      if (item.clean > 0) await make(item.clean);
      await pool.query(
        `INSERT INTO installed_apps (account_id, app_id, paid_price)
         VALUES ($1, 'h4ck', 0) ON CONFLICT DO NOTHING`,
        [owner.id],
      );
      const targets = await listTargetsFor(owner.id);
      const shown = targets.find(
        (entry) => entry.kind === "player" && entry.id === target.id,
      );
      if (shown) {
        assert.equal(shown.estimates?.scam?.packetsHeld ?? 0, item.clean);
      }
      assert.equal(
        await sumCleanScamQtyOnSubject(owner.id, "player", target.id),
        item.clean,
      );

      const action = () =>
        startHack(owner.id, {
          targetKind: "player",
          targetId: target.id,
          hackType: "scam",
          ...(item.want ? { packetQty: item.want } : {}),
        });
      if (item.used === 0) {
        await assert.rejects(action);
      } else {
        await action();
      }
      const reserved = await one(
        `SELECT COALESCE(SUM(qty), 0)::int AS qty FROM data_packets
         WHERE owner_account_id = $1 AND reserved_by_job_id IS NOT NULL`,
        [owner.id],
      );
      assert.equal(reserved.qty, item.used);
      assert.deepEqual(
        await one(
          `SELECT qty, infection_active, reserved_by_job_id
           FROM data_packets WHERE id = $1`,
          [infectedPacket],
        ),
        {
          qty: item.infected,
          infection_active: true,
          reserved_by_job_id: null,
        },
      );
    }
  });

  await test("20. Crossed simultaneous purchases of cards and viruses succeed", async () => {
    for (let i = 0; i < 10; i++) {
      const a = await makeAccount();
      const b = await makeAccount();
      let la: string;
      let lb: string;
      if (i % 2 === 0) {
        await addCard(a, deliveryCard, 1);
        await addCard(b, "yard-yardbirds-04", 1);
        la = (
          await post(a, "/api/amarket/list", {
            cardId: deliveryCard,
            qty: 1,
            price: 1000,
          })
        ).id;
        lb = (
          await post(b, "/api/amarket/list", {
            cardId: "yard-yardbirds-04",
            qty: 1,
            price: 1000,
          })
        ).id;
      } else {
        la = await seededVirus(a, a);
        lb = await seededVirus(b, b);
        await post(a, "/api/virus/list-market", { virusId: la, price: 1000 });
        await post(b, "/api/virus/list-market", { virusId: lb, price: 1000 });
      }
      await Promise.all([
        post(a, "/api/amarket/buy", { listingId: lb }),
        post(b, "/api/amarket/buy", { listingId: la }),
      ]);
    }
  });

  await test("21. Simultaneous cancellation and purchase of a virus confirm only one action", async () => {
    const seller = await makeAccount();
    const buyer = await makeAccount();
    for (let i = 0; i < 12; i++) {
      const id = await seededVirus(seller, seller);
      await post(seller, "/api/virus/list-market", {
        virusId: id,
        price: 1000,
      });
      const [bought, cancelled] = await Promise.all([
        app.inject({
          method: "POST",
          url: "/api/amarket/buy",
          headers: { cookie: buyer.cookie },
          payload: { listingId: id },
        }),
        app.inject({
          method: "POST",
          url: i % 2 === 0 ? "/api/amarket/cancel" : "/api/market/cancel",
          headers: { cookie: seller.cookie },
          payload: { listingId: id },
        }),
      ]);
      const successes = [bought.statusCode, cancelled.statusCode].filter(
        (status) => status === 200,
      );
      assert.equal(
        successes.length,
        1,
        `buy ${bought.statusCode} ${bought.body}; cancel ${cancelled.statusCode} ${cancelled.body}`,
      );
      const result = await virus(id);
      assert.equal(
        result.owner_account_id,
        bought.statusCode === 200 ? buyer.id : seller.id,
      );
      assert.equal(result.status, "ready");
    }
  });

  await test("22. Card transactions and notifications use the name BigBlackMarket", async () => {
    const seller = await makeAccount();
    const buyer = await makeAccount();
    await deliver("card market", seller, buyer, { clean: true });
    for (const who of [seller, buyer]) {
      const ledger = (
        await pool.query<{ memo: string }>(
          `SELECT memo FROM money_ledger WHERE account_id = $1`,
          [who.id],
        )
      ).rows.map((row) => row.memo);
      assert(ledger.some((memo) => memo.startsWith("BigBlackMarket ")));
      assert(!ledger.some((memo) => memo.includes("Amarket")));
      const notifications = (
        await pool.query<{ title: string; body: string }>(
          `SELECT title, body FROM os_notifications WHERE account_id = $1`,
          [who.id],
        )
      ).rows;
      assert(notifications.length > 0);
      assert(!JSON.stringify(notifications).includes("Amarket"));
    }
  });

  await test("23. Missions assign Scam and Sabotage only when clean data is available", async () => {
    const owner = await makeAccount();
    const id = await seededVirus(owner, owner);
    const npc = "npc-duna-the-dog";
    const company = "company-civicnet-domo";
    const nation = "state-golia";
    const first = await addData(owner, 100, npc);
    await infectData(owner, id, first, 100);
    await pool.query(
      `INSERT INTO data_packets (
         owner_account_id, subject_kind, subject_id, subject_label, qty,
         source, usable_for_scam_sale, still_occupies_memory,
         infection_active, infection_virus_id, infection_creator_account_id,
         infection_camouflager_account_id, infection_virus_type
       )
       SELECT $1, w.kind, w.id, w.label, 100, 'steal', TRUE, TRUE,
              TRUE, $2, $1, $1, 'slow_hack'
       FROM world_targets w
       WHERE w.id = ANY($3::text[])`,
      [owner.id, id, [company, nation]],
    );

    const originalRandom = Math.random;
    const originalQuery = pool.query.bind(pool);
    let selected = npc;
    let actionChoice = 0;

    // Restrict mission candidates to one target without changing other players.
    const queryMock = mock.method(
      pool,
      "query",
      async (text: string, values?: unknown[]) => {
        const result = await originalQuery(text, values);
        if (text === "SELECT id, kind, label, sec_rating FROM world_targets") {
          return {
            ...result,
            rows: result.rows.filter((row: Body) => row.id === selected),
          };
        }
        if (
          (text.includes("SELECT uf.account_id, uf.nick, ps.has_server") &&
            text.includes("uf.account_id <> $2")) ||
          (text.includes("FROM player_companies c") &&
            text.includes("ORDER BY lower(c.name)"))
        ) {
          return { ...result, rows: [] };
        }
        return result;
      },
    );
    Math.random = () => actionChoice;

    const sample = async () => {
      const result: Record<string, Set<string>> = {
        daily: new Set(),
        "weekly strong": new Set(),
        "weekly multiple": new Set(),
        replacement: new Set(),
      };
      for (const target of [npc, company]) {
        selected = target;
        for (let i = 0; i < 5; i++) {
          actionChoice = (i + 0.5) / 5;
          const groups = {
            daily: await pickDailyTargets(owner.id),
            "weekly strong": await pickWeeklyTargets(owner.id, "strong", 1),
            "weekly multiple": await pickWeeklyTargets(owner.id, "multiple", 3),
          };
          for (const [name, targets] of Object.entries(groups)) {
            assert.equal(targets.length, 1);
            assert.equal(targets[0]!.id, target);
            result[name]!.add(targets[0]!.hackType ?? "");
          }
          const replacement = await replaceFakeNewserJobsWithoutApp(owner.id, [
            {
              kind: "state",
              id: nation,
              label: "Test nation",
              done: false,
              hackType: "disinfo",
            },
          ]);
          assert(replacement);
          result.replacement!.add(replacement[0]!.hackType ?? "");
        }
      }
      return result;
    };

    try {
      const infectedOnly = await sample();
      for (const [name, types] of Object.entries(infectedOnly)) {
        assert(
          !types.has("scam") && !types.has("sabotage"),
          `${name} assigns an action that needs clean data: ${[...types]}`,
        );
      }

      await pool.query(
        `INSERT INTO data_packets (
           owner_account_id, subject_kind, subject_id, subject_label, qty,
           source, usable_for_scam_sale, still_occupies_memory
         )
         SELECT $1, w.kind, w.id, w.label, 1, 'steal', TRUE, TRUE
         FROM world_targets w
         WHERE w.id = ANY($2::text[])`,
        [owner.id, [npc, company, nation]],
      );
      const mixed = await sample();
      for (const [name, types] of Object.entries(mixed)) {
        assert(
          types.has("scam"),
          `${name} assigns Scam when clean data is available: ${[...types]}`,
        );
        assert(
          !types.has("sabotage"),
          `${name} assigns Sabotage with insufficient clean data`,
        );
      }

      await pool.query(
        `UPDATE data_packets SET qty = 100
         WHERE owner_account_id = $1 AND subject_id = $2
           AND infection_active = FALSE`,
        [owner.id, company],
      );
      const enough = await sample();
      for (const name of ["daily", "weekly strong", "weekly multiple"]) {
        assert(
          enough[name]!.has("sabotage"),
          `${name} assigns Sabotage when enough clean data is available`,
        );
      }
    } finally {
      Math.random = originalRandom;
      queryMock.mock.restore();
    }
  });

  if (results.some((result) => !result.ok)) {
    throw new Error("virus complete flow: some tests failed");
  }
}

main()
  .then(async () => {
    await app.close();
    await pool.query(`DELETE FROM accounts WHERE id = ANY($1::uuid[])`, [
      accounts,
    ]);
    await pool.end();
    process.exit(0);
  })
  .catch(async (error) => {
    console.error(error);
    process.exit(1);
  });

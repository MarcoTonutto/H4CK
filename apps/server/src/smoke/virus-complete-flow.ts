/**
 * Complete virus flow through the HTTP routes: creation, sale, purchase,
 * camouflage, and sale of infected cards and data.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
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
import { isNewbieShieldBlockingViruses } from "../economy/virusEffects.js";
import { amarketRoutes } from "../routes/amarket.js";
import { marketRoutes } from "../routes/market.js";
import { virusRoutes } from "../routes/virus.js";
import { markGamberoTutorialDone } from "./gamberoUnlock.js";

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
  assert.equal(final.attachment.virusVisible, false);
  assert.equal(final.attachment.virusId, null);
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
      { cardId: card, qty: 1, price: 1000, infectedCardId, infectedCardId },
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
    await test(`9. Protected newbie receives the object: ${channel}`, async () => {
      const sender = await makeAccount();
      const newbie = await makeAccount(true);
      assert(await isNewbieShieldBlockingViruses(newbie.id));
      await deliver(channel, sender, newbie);
      assert.deepEqual(await infections(newbie), []);
      assert(await isNewbieShieldBlockingViruses(newbie.id));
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

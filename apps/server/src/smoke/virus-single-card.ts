/**
 * Card camouflage accepts one card. Data camouflage still accepts groups.
 * BigBlackMarket tells every viewer whether a listed card has a virus.
 */
import "dotenv/config";
import type { AmarketStatusResponse } from "@h4ck/shared";
import cookie from "@fastify/cookie";
import Fastify from "fastify";
import { createSessionToken, hashPassword, hashToken } from "../auth/crypto.js";
import { COOKIE_NAME } from "../auth/session.js";
import { config } from "../config.js";
import { pool } from "../db/pool.js";
import { installStoreApp } from "../economy/store.js";
import {
  completeDueVirusWork,
  startVirusCamouflage,
} from "../economy/virus.js";
import { amarketRoutes } from "../routes/amarket.js";
import { virusRoutes } from "../routes/virus.js";
import { markGamberoTutorialDone } from "./gamberoUnlock.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function makeAccount(tag: string): Promise<string> {
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const nick = `card${tag}${stamp}`.slice(0, 20);
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash) VALUES ($1, $2) RETURNING id`,
    [
      `smoke-card-${tag}-${stamp}@example.com`,
      await hashPassword("smoketest-password"),
    ],
  );
  const id = rows[0]!.id;
  await pool.query(
    `INSERT INTO player_state (account_id, money, memory_cap, newbie_shield_ended)
     VALUES ($1, 5000000, 20000, TRUE)`,
    [id],
  );
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0)`,
    [id],
  );
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower)
     VALUES ($1, $2, lower($2))`,
    [id, nick],
  );
  await markGamberoTutorialDone(id);
  await installStoreApp(id, "bigblackmarket");
  return id;
}

async function sessionCookie(accountId: string): Promise<string> {
  const token = createSessionToken();
  await pool.query(
    `INSERT INTO sessions (account_id, token_hash, expires_at)
     VALUES ($1, $2, now() + interval '1 hour')`,
    [accountId, hashToken(token)],
  );
  return `${COOKIE_NAME}=${token}`;
}

async function makeVirus(accountId: string): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO viruses (creator_account_id, owner_account_id, virus_type, status)
     VALUES ($1, $1, 'data_siphon', 'ready') RETURNING id`,
    [accountId],
  );
  return rows[0]!.id;
}

async function finish(virusId: string): Promise<void> {
  await pool.query(
    `UPDATE viruses SET camouflage_ends_at = now() - interval '1 second'
     WHERE id = $1`,
    [virusId],
  );
  await completeDueVirusWork();
}

async function snapshot(accountId: string, virusId: string): Promise<string> {
  const money = await pool.query(
    `SELECT money::text FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const holdings = await pool.query(
    `SELECT card_id, qty, listed_qty FROM amarket_holdings
     WHERE account_id = $1 ORDER BY card_id`,
    [accountId],
  );
  const virus = await pool.query(
    `SELECT status, disguise_kind, disguise_card_id, disguise_data_qty
     FROM viruses WHERE id = $1`,
    [virusId],
  );
  return JSON.stringify([money.rows, holdings.rows, virus.rows]);
}

async function main() {
  const seller = await makeAccount("s");
  const buyer = await makeAccount("b");
  await installStoreApp(seller, "virus");
  const sellerCookie = await sessionCookie(seller);
  const buyerCookie = await sessionCookie(buyer);

  const infectedCard = "yard-yardbirds-01";
  const cleanCard = "yard-yardbirds-02";
  const defaultCard = "yard-yardbirds-03";
  const legacyCard = "yard-yardbirds-04";
  for (const [cardId, qty] of [
    [infectedCard, 1],
    [cleanCard, 2],
    [defaultCard, 1],
    [legacyCard, 2],
  ] as const) {
    await pool.query(
      `INSERT INTO amarket_holdings (account_id, card_id, qty, listed_qty)
       VALUES ($1, $2, $3, 0)`,
      [seller, cardId, qty],
    );
  }
  const app = Fastify({ logger: false });
  await app.register(cookie, { secret: config.sessionSecret });
  await app.register(virusRoutes);
  await app.register(amarketRoutes);
  await app.ready();

  const post = (
    path: string,
    payload: Record<string, unknown>,
    who = sellerCookie,
  ) =>
    app.inject({
      method: "POST",
      url: path,
      headers: { cookie: who },
      payload,
    });
  const market = async (who: string): Promise<AmarketStatusResponse> => {
    const response = await app.inject({
      method: "GET",
      url: "/api/amarket",
      headers: { cookie: who },
    });
    assert(response.statusCode === 200, `market loads: ${response.body}`);
    return response.json() as AmarketStatusResponse;
  };

  try {
    const virusId = await makeVirus(seller);
    const before = await snapshot(seller, virusId);
    const rejected = [
      { cardId: legacyCard, cardQty: 2 },
      { cardId: legacyCard, cardQty: 3 },
      { cardId: [infectedCard, cleanCard], cardQty: 1 },
      { cardId: infectedCard, cardIds: [infectedCard, cleanCard] },
    ];
    for (const selection of rejected) {
      const response = await post("/api/virus/camouflage", {
        virusId,
        disguiseKind: "card",
        ...selection,
      });
      assert(
        response.statusCode === 400,
        `multiple cards rejected: ${response.body}`,
      );
      assert(
        (response.json() as { error: string }).error ===
          "Choose only one card to camouflage a virus",
        `clear rejection message: ${response.body}`,
      );
    }
    let directRejected = false;
    try {
      await startVirusCamouflage(seller, {
        virusId,
        disguiseKind: "card",
        cardId: legacyCard,
        cardQty: 2,
      });
    } catch {
      directRejected = true;
    }
    assert(directRejected, "camouflage service rejects two cards");
    assert(
      (await snapshot(seller, virusId)) === before,
      "rejected camouflage changes no money, cards, or virus",
    );

    const single = await post("/api/virus/camouflage", {
      virusId,
      disguiseKind: "card",
      cardId: infectedCard,
      cardQty: 1,
    });
    assert(single.statusCode === 200, `one card accepted: ${single.body}`);
    await finish(virusId);

    const defaultVirus = await makeVirus(seller);
    const defaulted = await post("/api/virus/camouflage", {
      virusId: defaultVirus,
      disguiseKind: "card",
      cardId: defaultCard,
    });
    assert(
      defaulted.statusCode === 200,
      `omitted quantity means one card: ${defaulted.body}`,
    );
    await finish(defaultVirus);

    const groups = await pool.query<{ card_id: string; qty: number }>(
      `SELECT card_id, qty FROM infected_card_groups
       WHERE account_id = $1 ORDER BY card_id`,
      [seller],
    );
    assert(
      groups.rows.length === 2 && groups.rows.every((row) => row.qty === 1),
      "each camouflage infects exactly one card",
    );

    const packet = await pool.query<{ id: string }>(
      `INSERT INTO data_packets (
         owner_account_id, subject_kind, subject_id, subject_label,
         qty, source, usable_for_scam_sale, still_occupies_memory
       ) VALUES ($1, 'npc', 'npc-duna-the-dog', 'DunaTheDog', 5, 'steal', TRUE, TRUE)
       RETURNING id`,
      [seller],
    );
    await pool.query(
      `UPDATE player_state SET memory_used = memory_used + 5 WHERE account_id = $1`,
      [seller],
    );
    const dataVirus = await makeVirus(seller);
    const data = await post("/api/virus/camouflage", {
      virusId: dataVirus,
      disguiseKind: "data",
      packetId: packet.rows[0]!.id,
      dataQty: 3,
    });
    assert(data.statusCode === 200, `data group accepted: ${data.body}`);
    await finish(dataVirus);
    const infectedData = await pool.query<{ qty: number }>(
      `SELECT qty FROM data_packets
       WHERE owner_account_id = $1 AND infection_active = TRUE`,
      [seller],
    );
    assert(
      infectedData.rows.length === 1 && infectedData.rows[0]!.qty === 3,
      "data camouflage still infects a group",
    );

    const infectedListing = await post("/api/amarket/list", {
      cardId: infectedCard,
      qty: 1,
      price: 100,
    });
    assert(
      infectedListing.statusCode === 200,
      `infected card listed: ${infectedListing.body}`,
    );
    const infectedId = (
      infectedListing.json() as { id: string; hasVirus: boolean }
    ).id;
    assert(
      (infectedListing.json() as { hasVirus: boolean }).hasVirus === true,
      "listing response reports the virus",
    );
    const cleanListing = await post("/api/amarket/list", {
      cardId: cleanCard,
      qty: 2,
      price: 100,
    });
    assert(
      cleanListing.statusCode === 200,
      `clean cards listed: ${cleanListing.body}`,
    );
    const cleanId = (cleanListing.json() as { id: string }).id;

    for (const who of [sellerCookie, buyerCookie]) {
      const view = await market(who);
      assert(
        view.listings.find((row) => row.id === infectedId)?.hasVirus === true,
        "seller and buyer see that the card has a virus",
      );
      assert(
        view.listings.find((row) => row.id === cleanId)?.hasVirus === false,
        "seller and buyer see that the card has no virus",
      );
    }

    const cancelled = await post("/api/amarket/cancel", {
      listingId: infectedId,
    });
    assert(cancelled.statusCode === 200, `cancel listing: ${cancelled.body}`);
    const relisted = await post("/api/amarket/list", {
      cardId: infectedCard,
      qty: 1,
      price: 100,
    });
    assert(relisted.statusCode === 200, `relist card: ${relisted.body}`);
    const relistedId = (relisted.json() as { id: string }).id;
    assert(
      (await market(buyerCookie)).listings.find((row) => row.id === relistedId)
        ?.hasVirus === true,
      "cancelled and relisted card keeps its virus",
    );

    // A group created before the single card rule stays unchanged.
    const legacyVirus = await makeVirus(seller);
    await pool.query(
      `UPDATE viruses SET status = 'consumed', disguise_kind = 'card',
         disguise_card_id = $2, disguise_data_qty = 2, camouflaged_at = now()
       WHERE id = $1`,
      [legacyVirus, legacyCard],
    );
    await pool.query(
      `INSERT INTO infected_card_groups (
         account_id, card_id, qty, virus_id, creator_account_id,
         camouflager_account_id, virus_type
       ) VALUES ($1, $2, 2, $3, $1, $1, 'data_siphon')`,
      [seller, legacyCard, legacyVirus],
    );
    const legacySingle = await post("/api/amarket/list", {
      cardId: legacyCard,
      qty: 1,
      price: 100,
    });
    assert(
      legacySingle.statusCode === 400,
      "existing group still cannot be split",
    );
    const legacyWhole = await post("/api/amarket/list", {
      cardId: legacyCard,
      qty: 2,
      price: 100,
    });
    assert(
      legacyWhole.statusCode === 200,
      `existing whole group can be listed: ${legacyWhole.body}`,
    );
    assert(
      (legacyWhole.json() as { hasVirus: boolean }).hasVirus === true,
      "existing group listing reports the virus",
    );

    const bought = await post(
      "/api/amarket/buy",
      { listingId: relistedId },
      buyerCookie,
    );
    assert(bought.statusCode === 200, `buy infected card: ${bought.body}`);
    const infections = await pool.query(
      `SELECT id FROM virus_infections WHERE victim_account_id = $1 AND active = TRUE`,
      [buyer],
    );
    assert(
      infections.rows.length === 1,
      "buying an infected card still infects the buyer",
    );
    console.log("virus-single-card smoke ok");
  } finally {
    await app.close();
  }
}

main()
  .then(async () => {
    await pool.end();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error(err);
    await pool.end();
    process.exit(1);
  });

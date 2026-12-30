/**
 * Card camouflage accepts one card. Data camouflage still accepts groups.
 * BigBlackMarket tells only the seller whether a listed card or data has a virus.
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import type { AmarketStatusResponse, MarketStatusResponse } from "@h4ck/shared";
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
import { marketRoutes } from "../routes/market.js";
import { virusRoutes } from "../routes/virus.js";
import {
  closeDailyMissions,
  markGamberoTutorialDone,
} from "./gamberoUnlock.js";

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
  await closeDailyMissions(id);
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

function assertHidden(listing: object | undefined, message: string): void {
  assert(listing, `${message}: listing exists`);
  const leaked = Object.keys(listing).filter((key) =>
    /virus|infect|camouflag/i.test(key),
  );
  assert(leaked.length === 0, `${message}: ${leaked.join(", ")}`);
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
  await app.register(marketRoutes);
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

    const selectedInfected = await pool.query<{ id: string }>(
      `SELECT id FROM infected_card_groups WHERE account_id = $1 AND card_id = $2`,
      [seller, infectedCard],
    );
    const infectedCardId = selectedInfected.rows[0]!.id;
    const infectedListing = await post("/api/amarket/list", {
      cardId: infectedCard,
      qty: 1,
      price: 100,
      infectedCardId,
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

    const sellerCards = await market(sellerCookie);
    assert(
      sellerCards.listings.find((row) => row.id === infectedId)?.hasVirus ===
        true,
      "seller sees that the card has a virus",
    );
    assert(
      sellerCards.listings.find((row) => row.id === cleanId)?.hasVirus ===
        false,
      "seller sees that the card has no virus",
    );
    const buyerCards = await market(buyerCookie);
    for (const id of [infectedId, cleanId]) {
      assertHidden(
        buyerCards.listings.find((row) => row.id === id),
        "buyer receives no virus status for a card listing",
      );
    }

    const dataMarket = async (who: string): Promise<MarketStatusResponse> => {
      const response = await app.inject({
        method: "GET",
        url: "/api/market",
        headers: { cookie: who },
      });
      assert(
        response.statusCode === 200,
        `data market loads: ${response.body}`,
      );
      return response.json() as MarketStatusResponse;
    };
    const sellerPackets = await pool.query<{
      id: string;
      infection_active: boolean;
    }>(
      `SELECT id, infection_active FROM data_packets
       WHERE owner_account_id = $1 AND still_occupies_memory = TRUE`,
      [seller],
    );
    assert(
      sellerPackets.rows.length === 2,
      "seller has infected and clean data",
    );
    const dataListingIds: Array<{ id: string; infected: boolean }> = [];
    for (const row of sellerPackets.rows) {
      const listed = await post("/api/market/list", {
        packetId: row.id,
        price: 100,
      });
      assert(listed.statusCode === 200, `data listed: ${listed.body}`);
      const listing = (
        listed.json() as {
          listing: { id: string; hasVirus?: boolean };
        }
      ).listing;
      assert(
        listing.hasVirus === row.infection_active,
        "data listing response tells the seller the virus status",
      );
      dataListingIds.push({ id: listing.id, infected: row.infection_active });
    }
    const sellerData = await dataMarket(sellerCookie);
    const buyerData = await dataMarket(buyerCookie);
    for (const { id, infected } of dataListingIds) {
      assert(
        sellerData.listings.find((row) => row.id === id)?.hasVirus === infected,
        "seller sees the virus status of each own data listing",
      );
      assertHidden(
        buyerData.listings.find((row) => row.id === id),
        "buyer receives no virus status for a data listing",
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
      infectedCardId,
    });
    assert(relisted.statusCode === 200, `relist card: ${relisted.body}`);
    const relistedId = (relisted.json() as { id: string }).id;
    assert(
      (await market(sellerCookie)).listings.find((row) => row.id === relistedId)
        ?.hasVirus === true,
      "cancelled and relisted card keeps its virus",
    );
    assertHidden(
      (await market(buyerCookie)).listings.find((row) => row.id === relistedId),
      "buyer receives no virus status for a relisted card",
    );

    // Groups created before the single card rule are split by migration 103.
    const other = await makeAccount("o");
    const otherCookie = await sessionCookie(other);
    const threeCard = "yard-yardbirds-05";
    const listedCard = "yard-yardbirds-07";
    const expiredCard = "yard-yardbirds-08";
    const pendingCard = "yard-yardbirds-09";
    const singleListedCard = "yard-yardbirds-10";

    async function legacyGroup(
      owner: string,
      cardId: string,
      qty: number,
      listingStatus?: "active" | "expired",
    ): Promise<{ id: string; listingId: string | null }> {
      const virus = await makeVirus(owner);
      await pool.query(
        `UPDATE viruses SET status = 'consumed', disguise_kind = 'card',
           disguise_card_id = $2, disguise_data_qty = $3, camouflaged_at = now()
         WHERE id = $1`,
        [virus, cardId, qty],
      );
      let listingId: string | null = null;
      if (listingStatus) {
        const listing = await pool.query<{ id: string }>(
          `INSERT INTO amarket_card_listings (
             seller_account_id, card_id, qty, price, status, expires_at,
             infection_active, infection_virus_id, infection_creator_account_id,
             infection_camouflager_account_id, infection_virus_type
           ) VALUES ($1, $2, $3, 200, $4, now() + interval '1 day',
                     TRUE, $5, $1, $1, 'data_siphon')
           RETURNING id`,
          [owner, cardId, qty, listingStatus, virus],
        );
        listingId = listing.rows[0]!.id;
      }
      const group = await pool.query<{ id: string }>(
        `INSERT INTO infected_card_groups (
           account_id, card_id, qty, virus_id, creator_account_id,
           camouflager_account_id, virus_type, listing_id
         ) VALUES ($1, $2, $3, $4, $1, $1, 'data_siphon', $5)
         RETURNING id`,
        [owner, cardId, qty, virus, listingId],
      );
      return { id: group.rows[0]!.id, listingId };
    }

    for (const [owner, cardId, qty, listed] of [
      [other, threeCard, 3, 0],
      [other, listedCard, 4, 3],
      [other, expiredCard, 2, 1],
      [other, pendingCard, 3, 3],
      [other, singleListedCard, 1, 1],
    ] as const) {
      await pool.query(
        `INSERT INTO amarket_holdings (account_id, card_id, qty, listed_qty)
         VALUES ($1, $2, $3, $4)`,
        [owner, cardId, qty, listed],
      );
    }

    await legacyGroup(seller, legacyCard, 2);
    await legacyGroup(other, threeCard, 3);
    const listedGroup = await legacyGroup(other, listedCard, 2, "active");
    await legacyGroup(other, expiredCard, 2, "expired");

    // Unrelated active listings must remain on the market.
    const unrelated = await pool.query<{ id: string }>(
      `INSERT INTO amarket_card_listings (
         seller_account_id, card_id, qty, price, status, expires_at
       ) VALUES ($1, $2, 1, 100, 'active', now() + interval '1 day'),
                ($1, $3, 1, 100, 'active', now() + interval '1 day')
       RETURNING id`,
      [other, listedCard, expiredCard],
    );
    const singleListed = await legacyGroup(
      other,
      singleListedCard,
      1,
      "active",
    );

    const pendingVirus = await makeVirus(other);
    await pool.query(
      `UPDATE viruses SET status = 'camouflaging', disguise_kind = 'card',
         disguise_card_id = $2, disguise_data_qty = 3,
         camouflage_started_at = now(),
         camouflage_ends_at = now() + interval '4 hours',
         camouflage_object_rule = TRUE
       WHERE id = $1`,
      [pendingVirus, pendingCard],
    );
    const pendingDataVirus = await makeVirus(other);
    await pool.query(
      `UPDATE viruses SET status = 'camouflaging', disguise_kind = 'data',
         disguise_data_qty = 2,
         camouflage_started_at = now(),
         camouflage_ends_at = now() + interval '4 hours',
         camouflage_object_rule = TRUE
       WHERE id = $1`,
      [pendingDataVirus],
    );
    await pool.query(
      `INSERT INTO data_packets (
         owner_account_id, subject_kind, subject_id, subject_label,
         qty, source, usable_for_scam_sale, still_occupies_memory,
         reserved_by_virus_id
       ) VALUES ($1, 'npc', 'npc-duna-the-dog', 'DunaTheDog', 2, 'steal',
                 TRUE, TRUE, $2)`,
      [other, pendingDataVirus],
    );

    const accounts = [seller, other];
    const groupsOf = async () =>
      (
        await pool.query(
          `SELECT * FROM infected_card_groups
           WHERE account_id = ANY($1::uuid[]) ORDER BY id`,
          [accounts],
        )
      ).rows;
    const dataOf = async () =>
      (
        await pool.query(
          `SELECT * FROM data_packets
           WHERE owner_account_id = ANY($1::uuid[]) ORDER BY id`,
          [accounts],
        )
      ).rows;
    const moneyOf = async () =>
      JSON.stringify(
        (
          await pool.query(
            `SELECT account_id, money::text FROM player_state
             WHERE account_id = ANY($1::uuid[]) ORDER BY account_id`,
            [accounts],
          )
        ).rows,
      );
    const holdingOf = async (owner: string, cardId: string) => {
      const result = await pool.query<{ qty: number; listed_qty: number }>(
        `SELECT qty, listed_qty FROM amarket_holdings
         WHERE account_id = $1 AND card_id = $2`,
        [owner, cardId],
      );
      return result.rows[0]!;
    };

    const groupsBefore = await groupsOf();
    const dataBefore = JSON.stringify(await dataOf());
    const moneyBefore = await moneyOf();
    const pendingState = async () =>
      JSON.stringify([
        (
          await pool.query(`SELECT * FROM viruses WHERE id = $1`, [
            pendingVirus,
          ])
        ).rows,
        await holdingOf(other, pendingCard),
      ]);
    const pendingBefore = await pendingState();

    const repair = readFileSync(
      new URL(
        "../db/migrations/103_split_infected_card_groups.sql",
        import.meta.url,
      ),
      "utf8",
    );
    const applyRepair = async () => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query(repair);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    };
    await applyRepair();

    const groupsAfter = await groupsOf();
    assert(
      groupsAfter.length === groupsBefore.length,
      "every infected group keeps one infected card",
    );
    for (const original of groupsBefore) {
      const repaired = groupsAfter.find((row) => row.id === original.id);
      assert(repaired && repaired.qty === 1, "repaired group infects one card");
      for (const field of [
        "account_id",
        "card_id",
        "virus_id",
        "creator_account_id",
        "camouflager_account_id",
        "virus_type",
      ]) {
        assert(
          repaired[field] === original[field],
          `repaired card keeps ${field}`,
        );
      }
      if (original.qty === 1) {
        assert(
          repaired.listing_id === original.listing_id,
          "single infected card keeps its listing",
        );
      } else {
        assert(repaired.listing_id === null, "split card returns to inventory");
      }
    }
    assert(
      JSON.stringify(await dataOf()) === dataBefore,
      "repair leaves camouflaged data groups unchanged",
    );
    assert((await moneyOf()) === moneyBefore, "repair moves no money");
    assert(
      (await pendingState()) === pendingBefore,
      "repair leaves pending camouflage and its reserved cards unchanged",
    );
    const listingStatuses = await pool.query<{ id: string; status: string }>(
      `SELECT id, status FROM amarket_card_listings
       WHERE id = ANY($1::uuid[])`,
      [
        [
          listedGroup.listingId,
          singleListed.listingId,
          ...unrelated.rows.map((row) => row.id),
        ],
      ],
    );
    for (const row of listingStatuses.rows) {
      assert(
        row.status ===
          (row.id === listedGroup.listingId ? "cancelled" : "active"),
        "only listings of several infected cards return to the seller",
      );
    }
    assert(
      (await holdingOf(other, listedCard)).listed_qty === 1 &&
        (await holdingOf(other, expiredCard)).listed_qty === 1 &&
        (await holdingOf(seller, legacyCard)).qty === 2,
      "repair releases only active group listings and keeps every card",
    );
    await applyRepair();
    assert(
      JSON.stringify(await groupsOf()) === JSON.stringify(groupsAfter) &&
        (await holdingOf(other, listedCard)).listed_qty === 1,
      "repeating the repair changes nothing",
    );

    await completeDueVirusWork();
    assert(
      (await pendingState()) === pendingBefore,
      "pending camouflage waits for its original end time",
    );
    await finish(pendingVirus);
    await finish(pendingDataVirus);
    const pendingHolding = await holdingOf(other, pendingCard);
    assert(
      pendingHolding.qty === 3 && pendingHolding.listed_qty === 0,
      "completed camouflage releases all three cards",
    );
    const pendingGroups = (await groupsOf()).filter(
      (row) => row.card_id === pendingCard,
    );
    assert(
      pendingGroups.length === 1 &&
        pendingGroups[0]!.qty === 1 &&
        pendingGroups[0]!.virus_id === pendingVirus,
      "pending camouflage infects only one card when it finishes",
    );
    const pendingData = (await dataOf()).filter(
      (row) => row.infection_virus_id === pendingDataVirus,
    );
    assert(
      pendingData.length === 1 &&
        pendingData[0]!.qty === 2 &&
        pendingData[0]!.infection_active === true,
      "pending data camouflage still infects a group",
    );

    // List the clean cards, then explicitly select the single infected card.
    for (const [ownerCookie, cardId, count] of [
      [sellerCookie, legacyCard, 2],
      [otherCookie, threeCard, 3],
      [otherCookie, pendingCard, 3],
    ] as const) {
      for (let index = 0; index < count; index += 1) {
        const owner = ownerCookie === sellerCookie ? seller : other;
        const infectedGroup = (await groupsOf()).find(
          (row) =>
            row.account_id === owner &&
            row.card_id === cardId &&
            row.listing_id === null,
        );
        const listed = await post(
          "/api/amarket/list",
          {
            cardId,
            qty: 1,
            price: 100,
            ...(index === count - 1
              ? { infectedCardId: infectedGroup!.id }
              : {}),
          },
          ownerCookie,
        );
        assert(
          listed.statusCode === 200,
          `repaired card sold individually: ${listed.body}`,
        );
        const id = (listed.json() as { id: string }).id;
        const expectedVirus = index === count - 1;
        const ownerView = (await market(ownerCookie)).listings.find(
          (row) => row.id === id,
        );
        assert(
          ownerView?.qty === 1 && ownerView.hasVirus === expectedVirus,
          "seller sees the virus only on the infected single card",
        );
        const buyerView = (await market(buyerCookie)).listings.find(
          (row) => row.id === id,
        );
        assert(buyerView?.qty === 1, "buyer sees the repaired single card");
        assertHidden(
          buyerView,
          "buyer receives no virus status for a repaired card",
        );
        if (index === 0 && cardId === legacyCard) {
          const purchase = await post(
            "/api/amarket/buy",
            { listingId: id },
            buyerCookie,
          );
          assert(
            purchase.statusCode === 200,
            `buy cleaned card: ${purchase.body}`,
          );
          const buyerInfections = await pool.query(
            `SELECT id FROM virus_infections
             WHERE victim_account_id = $1 AND active = TRUE`,
            [buyer],
          );
          assert(
            buyerInfections.rows.length === 0,
            "buying a cleaned card does not infect the buyer",
          );
        }
      }
    }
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
    const boughtCards = bought.json() as AmarketStatusResponse;
    for (const listing of boughtCards.listings) {
      if (listing.listingKind !== "virus") {
        assertHidden(
          listing,
          "card purchase response reveals no virus status of other listings",
        );
      }
    }
    const infectedDataListing = dataListingIds.find((row) => row.infected)!;
    const dataBuyer = await makeAccount("d");
    const boughtData = await post(
      "/api/market/buy-data",
      { listingId: infectedDataListing.id },
      await sessionCookie(dataBuyer),
    );
    assert(
      boughtData.statusCode === 200,
      `buy infected data: ${boughtData.body}`,
    );
    const dataInfections = await pool.query(
      `SELECT id FROM virus_infections
       WHERE victim_account_id = $1 AND active = TRUE`,
      [dataBuyer],
    );
    assert(
      dataInfections.rows.length >= 1,
      "buying infected data still infects the buyer",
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

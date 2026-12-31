/**
 * Vanity smoke: showcase lock, refused unlock and sale, police seizure of
 * unbacked showcased data, special objects, ultra card lookup, and what the
 * inventory picker offers.
 */
import "dotenv/config";
import { VANITY_SPECIALS, VANITY_ULTRA_CARDS, amarketCardLookup } from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import { applyPoliceRaid } from "../economy/police.js";
import { listPackets } from "../h4ck/packets.js";
import { grantInventorySpecial, loadSpecialViews } from "../economy/specialItems.js";
import {
  addToShowcase,
  listShowcase,
  listShowcaseChoices,
  listShowcaseFeed,
  removeFromShowcase,
} from "../social/showcase.js";
import { getPublicProfileForViewer } from "../social/profileView.js";
import { upsertMyProfile } from "../social/profile.js";
import { setInventoryLock } from "../economy/itemLock.js";
import {
  createMarketListing,
  createMarketListingFromSubject,
} from "../economy/market.js";
import {
  sellNpcBatch,
  sellPacketToNpc,
  sellSubjectQtyToNpc,
} from "../h4ck/sell.js";
import { sendMail } from "../economy/mail.js";
import { startVirusCamouflage } from "../economy/virus.js";
import { forceCompleteJob, startHack } from "../h4ck/jobs.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function expectRejected(
  run: () => Promise<unknown>,
  msg: string,
): Promise<void> {
  try {
    await run();
  } catch {
    return;
  }
  throw new Error(`SMOKE FAIL: ${msg}`);
}

async function packetState(
  packetId: string,
): Promise<{ qty: number; showcased: boolean }> {
  const { rows } = await pool.query<{ qty: number; showcased: boolean }>(
    `SELECT qty, showcased FROM data_packets WHERE id = $1`,
    [packetId],
  );
  assert(rows[0], "showcased packet still exists");
  return rows[0];
}

async function createAccount(email: string, nick: string): Promise<string> {
  const passwordHash = await hashPassword("smoketest-password");
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash)
     VALUES ($1, $2)
     RETURNING id`,
    [email, passwordHash],
  );
  const accountId = rows[0]!.id;
  await pool.query(`INSERT INTO player_state (account_id, money) VALUES ($1, 5000000)`, [
    accountId,
  ]);
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0), ($1, 'bigblackmarket', 800)`,
    [accountId],
  );
  await upsertMyProfile(accountId, nick, "vanity smoke");
  return accountId;
}

async function offered(accountId: string, key: string) {
  const choices = await listShowcaseChoices(accountId);
  return choices.find((choice) => choice.key === key);
}

async function checkPickerChoices(owner: string): Promise<void> {
  const packet = await pool.query<{ id: string }>(
    `INSERT INTO data_packets (
       owner_account_id, subject_kind, subject_id, subject_label,
       qty, source, usable_for_scam_sale, still_occupies_memory
     ) VALUES ($1, 'npc', 'npc-picker', 'Picker Target', 10, 'steal', TRUE, TRUE)
     RETURNING id`,
    [owner],
  );
  await createMarketListing(owner, packet.rows[0]!.id, 10, 4);
  const data = await offered(owner, "npc:npc-picker");
  assert(data?.quantity === 6, "listed data is not offered");
  assert(data.imagePath, "data choice has a picture");
  const shownData = await addToShowcase(owner, "data", "npc:npc-picker");
  assert(shownData.imagePath === data.imagePath, "data photo keeps the picture");
  const stillListed = await pool.query<{ showcased: boolean }>(
    `SELECT dp.showcased FROM market_listings ml
     JOIN data_packets dp ON dp.id = ml.packet_id
     WHERE ml.seller_account_id = $1 AND ml.status = 'active'`,
    [owner],
  );
  assert(
    stillListed.rows.length === 1 && !stillListed.rows[0]!.showcased,
    "listed copy stays out of the showcase",
  );

  const part = await pool.query<{ id: string }>(
    `INSERT INTO inventory_components (account_id, component_kind, component_level)
     VALUES ($1, 'hard_disk', 2)
     RETURNING id`,
    [owner],
  );
  const partId = part.rows[0]!.id;
  await setInventoryLock(owner, {
    kind: "component",
    componentId: partId,
    locked: true,
  });
  assert(!(await offered(owner, partId)), "locked item is not offered");
  await setInventoryLock(owner, {
    kind: "component",
    componentId: partId,
    locked: false,
  });
  const partChoice = await offered(owner, partId);
  assert(partChoice && !partChoice.name.includes("_"), "part has its label");
  const shownPart = await addToShowcase(owner, "component", partId);
  assert(shownPart.name === partChoice.name, "part photo keeps its label");

  const cardId = "ultra-ghost-ledger";
  await pool.query(
    `INSERT INTO amarket_holdings (account_id, card_id, qty, listed_qty)
     VALUES ($1, $2, 3, 0)
     ON CONFLICT (account_id, card_id) DO UPDATE SET qty = 3, listed_qty = 0`,
    [owner, cardId],
  );
  const group = await pool.query<{ id: string }>(
    `INSERT INTO infected_card_groups
       (account_id, card_id, qty, creator_account_id, camouflager_account_id, virus_type)
     VALUES ($1, $2, 1, $1, $1, 'thin_loot')
     RETURNING id`,
    [owner, cardId],
  );
  const infectedKey = `infected:${group.rows[0]!.id}`;
  assert((await offered(owner, cardId))?.quantity === 2, "clean copies counted");
  const infected = await offered(owner, infectedKey);
  assert(infected?.infected, "owner sees which copy has a virus");
  const shownCard = await addToShowcase(owner, "card", infectedKey);
  const feed = await listShowcaseFeed(owner);
  assert(
    !/infected/iu.test(shownCard.name) &&
      feed.every((post) => !/infected/iu.test(post.item.name)),
    "a card virus is not public",
  );
  await addToShowcase(owner, "card", cardId);
  assert(!(await offered(owner, cardId)), "shown card is not offered again");
  await expectRejected(
    () => addToShowcase(owner, "card", cardId),
    "one clean copy per card",
  );
}

async function main() {
  assert(VANITY_SPECIALS.length === 50, "50 special objects");
  assert(VANITY_ULTRA_CARDS.length === 5, "5 ultra cards");
  assert(amarketCardLookup("ultra-ghost-ledger")?.rarity === "ultra", "ultra lookup");

  const stamp = Date.now();
  const owner = await createAccount(`vanity-owner-${stamp}@smoke.test`, `VanOwn${stamp % 100000}`);
  const viewer = await createAccount(`vanity-view-${stamp}@smoke.test`, `VanView${stamp % 100000}`);

  const packet = await pool.query<{ id: string }>(
    `INSERT INTO data_packets (
       owner_account_id, subject_kind, subject_id, subject_label,
       qty, source, usable_for_scam_sale, still_occupies_memory, backed_up
     ) VALUES ($1, 'npc', 'npc-duna', 'DunaTheDog', 4, 'steal', TRUE, TRUE, FALSE)
     RETURNING id`,
    [owner],
  );
  const packetId = packet.rows[0]!.id;

  const shown = await addToShowcase(owner, "data", "npc:npc-duna");
  assert(shown.kind === "data", "data entered showcase");
  const inventory = await listPackets(owner);
  assert(
    inventory.every((row) => row.id !== packetId),
    "showcased data left inventory",
  );

  const viewerNick = `VanView${stamp % 100000}`;
  for (const accountId of [owner, viewer]) {
    await pool.query(
      `INSERT INTO installed_apps (account_id, app_id, paid_price)
       VALUES ($1, 'mail', 0), ($1, 'virus', 0), ($1, 'h4ck', 0)
       ON CONFLICT DO NOTHING`,
      [accountId],
    );
    await pool.query(
      `UPDATE player_state
       SET has_server = TRUE, power_level = 4, speed_level = 4,
           newbie_shield_ended = TRUE, memory_cap = 200
       WHERE account_id = $1`,
      [accountId],
    );
  }

  await expectRejected(
    () =>
      setInventoryLock(owner, {
        kind: "data",
        locked: false,
        subjectKind: "npc",
        subjectId: "npc-duna",
      }),
    "showcase data cannot be unlocked from BigBlackMarket",
  );
  const lockLeft = await pool.query(
    `SELECT 1 FROM inventory_item_locks
     WHERE account_id = $1 AND item_kind = 'data' AND item_key = 'npc:npc-duna'`,
    [owner],
  );
  assert(lockLeft.rows.length === 1, "showcase lock stays after refused unlock");

  // Sale must refuse showcased data even if the lock row is gone.
  await pool.query(
    `DELETE FROM inventory_item_locks
     WHERE account_id = $1 AND item_kind = 'data' AND item_key = 'npc:npc-duna'`,
    [owner],
  );
  await expectRejected(
    () => sellPacketToNpc(owner, packetId, 1),
    "showcased data cannot be sold by packet",
  );
  await expectRejected(
    () => sellSubjectQtyToNpc(owner, "npc", "npc-duna", 1),
    "showcased data cannot be sold by subject",
  );
  await expectRejected(
    () =>
      sellNpcBatch(owner, [
        {
          subjectKind: "npc",
          subjectId: "npc-duna",
          qty: 1,
          packetId,
        },
      ]),
    "showcased data cannot be sold in a batch",
  );
  await expectRejected(
    () => createMarketListing(owner, packetId, 10, 1),
    "showcased data cannot be listed by packet",
  );
  await expectRejected(
    () => createMarketListingFromSubject(owner, "npc", "npc-duna", 1, 10),
    "showcased data cannot be listed by subject",
  );
  await expectRejected(
    () =>
      sendMail(owner, {
        toNick: viewerNick,
        title: "showcase",
        packetId,
        dataQty: 1,
      }),
    "showcased data cannot be mailed",
  );
  const virus = await pool.query<{ id: string }>(
    `INSERT INTO viruses (creator_account_id, owner_account_id, virus_type, status)
     VALUES ($1, $1, 'thin_loot', 'ready')
     RETURNING id`,
    [owner],
  );
  await expectRejected(
    () =>
      startVirusCamouflage(owner, {
        virusId: virus.rows[0]!.id,
        disguiseKind: "data",
        packetId,
        dataQty: 1,
      }),
    "showcased data cannot camouflage a virus",
  );
  await startHack(viewer, {
    hackType: "steal_data",
    targetId: owner,
    targetKind: "player",
  });
  await forceCompleteJob(viewer, "succeeded");
  const afterAttempts = await packetState(packetId);
  assert(
    afterAttempts.qty === 4 && afterAttempts.showcased === true,
    "Mail, virus, theft, sale, and trade left showcased data untouched",
  );
  const listed = await pool.query(
    `SELECT 1 FROM market_listings
     WHERE seller_account_id = $1 AND status = 'active'`,
    [owner],
  );
  assert(listed.rows.length === 0, "showcased data was not listed");
  await pool.query(
    `INSERT INTO inventory_item_locks (account_id, item_kind, item_key)
     VALUES ($1, 'data', 'npc:npc-duna')
     ON CONFLICT DO NOTHING`,
    [owner],
  );

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `SELECT account_id FROM player_state WHERE account_id = $1 FOR UPDATE`,
      [owner],
    );
    await applyPoliceRaid(client, owner);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  const afterRaid = await pool.query(`SELECT id FROM data_packets WHERE id = $1`, [
    packetId,
  ]);
  assert(afterRaid.rows.length === 0, "police seized unbacked showcased data");
  const showcaseAfter = await listShowcase(owner);
  assert(
    showcaseAfter.every((item) => item.id !== shown.id),
    "showcase dropped seized data",
  );

  const grantClient = await pool.connect();
  let specialRowId = "";
  try {
    await grantClient.query("BEGIN");
    specialRowId = await grantInventorySpecial(
      grantClient,
      owner,
      VANITY_SPECIALS[0]!.id,
    );
    await grantClient.query("COMMIT");
  } catch (err) {
    await grantClient.query("ROLLBACK");
    throw err;
  } finally {
    grantClient.release();
  }
  const specials = await loadSpecialViews(owner);
  assert(
    specials.some((item) => item.id === specialRowId),
    "special item is in inventory",
  );
  const specialShown = await addToShowcase(owner, "special", specialRowId);
  const specialsAfter = await loadSpecialViews(owner);
  assert(
    specialsAfter.every((item) => item.id !== specialRowId),
    "showcased special left inventory",
  );
  await removeFromShowcase(owner, specialShown.id);
  const specialsBack = await loadSpecialViews(owner);
  assert(
    specialsBack.some((item) => item.id === specialRowId),
    "owner can take a special item back from showcase",
  );

  await pool.query(
    `INSERT INTO amarket_holdings (account_id, card_id, qty, listed_qty)
     VALUES ($1, $2, 1, 0)
     ON CONFLICT (account_id, card_id) DO UPDATE SET qty = 1`,
    [owner, "ultra-midnight-vault"],
  );
  const cardShown = await addToShowcase(owner, "card", "ultra-midnight-vault");
  const profile = await getPublicProfileForViewer(viewer, `VanOwn${stamp % 100000}`);
  assert(
    (profile.showcase ?? []).some((item) => item.id === cardShown.id),
    "viewer sees showcase photos without Spy",
  );
  assert(profile.intel.unlocked === false, "viewer data stays hidden without Spy");

  // A separate account: the raid above leaves the first owner police locked.
  await checkPickerChoices(
    await createAccount(`vanity-pick-${stamp}@smoke.test`, `VanPick${stamp % 100000}`),
  );

  console.log("vanity smoke ok");
  await pool.end();
}

main().catch(async (err) => {
  console.error(err);
  await pool.end();
  process.exit(1);
});

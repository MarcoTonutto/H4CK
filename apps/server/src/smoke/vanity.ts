/**
 * Vanity smoke: showcase lock, police seizure of unbacked showcased data,
 * special objects, and ultra card lookup.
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
  removeFromShowcase,
} from "../social/showcase.js";
import { getPublicProfileForViewer } from "../social/profileView.js";
import { upsertMyProfile } from "../social/profile.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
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

  console.log("vanity smoke ok");
  await pool.end();
}

main().catch(async (err) => {
  console.error(err);
  await pool.end();
  process.exit(1);
});

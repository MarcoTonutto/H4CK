/** Local smoke for the end of the newbie shield. */
import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  HARDENED_RACK_NPC_ID,
  NEWBIE_PROTECTION_DAYS,
  NEWBIE_SERVER_LEVEL_EXIT,
  memoryCapForLevel,
  type ServerAxisId,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { adminSetServerLevels } from "../economy/admin.js";
import { collectAiAgentTargetPool } from "../economy/aiAgentsTargets.js";
import { dispatchHelperJob } from "../economy/aiHelpers.js";
import {
  downloadMailAttachments,
  getMailStatus,
  markMailRead,
  sendMail,
} from "../economy/mail.js";
import { buyMarketListing, createMarketListing } from "../economy/market.js";
import { pickStealTarget } from "../economy/playerBotActions.js";
import { upgradeServerAxis } from "../economy/serverhub.js";
import {
  cancelHack,
  getH4ckStatus,
  listTargetsFor,
  searchTargetsFor,
  startHack,
} from "../h4ck/service.js";
import { assertTargetAttackable } from "../h4ck/targets.js";
import { listAllCandidates, listSocialPlayers } from "../missions/targets.js";
import { getPublicProfileForViewer } from "../social/profileView.js";
import { markGamberoTutorialDone } from "./gamberoUnlock.js";

const AXES: ServerAxisId[] = ["memory", "power", "speed", "security", "loot"];
const accounts: string[] = [];

interface Account {
  id: string;
  nick: string;
}

async function makeAccount(daysOld = 0): Promise<Account> {
  // Sorts first, so the capped target list includes it.
  const nick = `0000ns${randomUUID().replaceAll("-", "").slice(0, 10)}`;
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash, created_at)
     VALUES ($1, 'x', now() - make_interval(days => $2)) RETURNING id`,
    [`${nick}@example.com`, daysOld],
  );
  const id = rows[0]!.id;
  accounts.push(id);
  await pool.query(
    `INSERT INTO player_state (account_id, money) VALUES ($1, 100000000)`,
    [id],
  );
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     SELECT $1, app, 0 FROM unnest($2::text[]) AS app`,
    [
      id,
      ["userfaces", "h4ck", "serverhub", "bigblackmarket", "mail", "aihelpers"],
    ],
  );
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower)
     VALUES ($1, $2, lower($2))`,
    [id, nick],
  );
  await markGamberoTutorialDone(id);
  return { id, nick };
}

async function giveData(
  owner: Account,
  qty: number,
  kind = "npc",
  subject: string = HARDENED_RACK_NPC_ID,
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO data_packets (owner_account_id, subject_kind, subject_id, subject_label, qty, source, usable_for_scam_sale, still_occupies_memory)
     VALUES ($1, $2, $3, 'Target', $4, 'steal', TRUE, TRUE) RETURNING id`,
    [owner.id, kind, subject, qty],
  );
  await pool.query(
    `UPDATE player_state SET memory_used = memory_used + $2 WHERE account_id = $1`,
    [owner.id, qty],
  );
  return rows[0]!.id;
}

async function setLevels(who: Account, level: number): Promise<void> {
  await pool.query(
    `UPDATE player_state
     SET has_server = TRUE, memory_cap = $3, memory_level = $2,
         power_level = $2, speed_level = $2, security_level = $2, loot_level = $2
     WHERE account_id = $1`,
    [who.id, level, memoryCapForLevel(level)],
  );
}

async function state(who: Account) {
  const { rows } = await pool.query<{
    ended: boolean;
    used: number;
  }>(
    `SELECT newbie_shield_ended AS ended, memory_used AS used
     FROM player_state WHERE account_id = $1`,
    [who.id],
  );
  return rows[0]!;
}

let attacker: Account;

async function isProtected(who: Account): Promise<boolean> {
  try {
    await assertTargetAttackable(attacker.id, "player", who.id, {
      hackType: "steal_data",
    });
    return false;
  } catch (err) {
    assert.equal((err as { code?: string }).code, "NEWBIE_PROTECTED");
    return true;
  }
}

/** Every reader of the shield must agree. */
async function assertEveryReader(who: Account, shielded: boolean) {
  const listed = (await listTargetsFor(attacker.id)).find(
    (t) => t.id === who.id,
  );
  assert.equal(listed?.protected, shielded, "target list");

  const found = await searchTargetsFor(attacker.id, {
    category: "person",
    q: who.nick,
  });
  assert.equal(
    found.results.find((t) => t.id === who.id)?.protected,
    shielded,
    "target search",
  );

  await giveData(attacker, 1, "player", who.id);
  const held = await searchTargetsFor(attacker.id, {
    category: "person",
    usableOnly: true,
  });
  assert.equal(
    held.results.find((t) => t.id === who.id)?.protected,
    shielded,
    "held data list",
  );

  const profile = await getPublicProfileForViewer(attacker.id, who.nick);
  assert.equal(profile.spy.available, !shielded, "spy offer");

  const crawlers = await collectAiAgentTargetPool(
    attacker.id,
    "easy",
    "steal_data",
  );
  assert.equal(
    crawlers.eligible.some((t) => t.id === who.id),
    !shielded,
    "DataCrawlers",
  );

  const missions = await listAllCandidates(attacker.id);
  assert.equal(
    missions.rows.some((t) => t.id === who.id),
    !shielded,
    "Missions",
  );
  const social = await listSocialPlayers(attacker.id);
  assert.equal(
    social.find((t) => t.id === who.id)?.shielded,
    shielded,
    "secret missions",
  );

  if (shielded) {
    const random = Math.random;
    Math.random = () => 0;
    try {
      for (let i = 0; i < 5; i++) {
        assert.notEqual((await pickStealTarget(attacker.id))?.targetId, who.id);
      }
    } finally {
      Math.random = random;
    }

    const { rows: helpers } = await pool.query(
      `INSERT INTO ai_helpers (account_id, slot_index, status, hack_type, target_kind, target_id, target_label, duration_days, prepaid_cost, run_started_at, run_ends_at)
       VALUES ($1, 1, 'active', 'steal_data', 'player', $2, 'Target', 1, 100000, now(), now() + interval '1 day')
       RETURNING *`,
      [attacker.id, who.id],
    );
    assert.equal(
      await dispatchHelperJob(
        attacker.id,
        helpers[0] as Parameters<typeof dispatchHelperJob>[1],
      ),
      null,
    );
    const { rows: after } = await pool.query<{ last_skip_reason: string }>(
      `DELETE FROM ai_helpers WHERE account_id = $1 RETURNING last_skip_reason`,
      [attacker.id],
    );
    assert.match(after[0]!.last_skip_reason, /Newbie shield/);
  }

  assert.equal(await isProtected(who), shielded, "attack gate");
}

async function main(): Promise<void> {
  attacker = await makeAccount(30);
  await setLevels(attacker, 1);
  await pool.query(
    `UPDATE player_state SET power_level = 20, speed_level = 20 WHERE account_id = $1`,
    [attacker.id],
  );

  const status = await getH4ckStatus(attacker.id);
  assert.equal(status.constants.newbieProtectionDays, 14);
  assert.equal(status.constants.newbieServerLevelExit, 5);

  // 50 held data keep the shield.
  const holder = await makeAccount();
  await giveData(holder, 50);
  await assertEveryReader(holder, true);
  assert.equal((await state(holder)).ended, false);

  for (const hackType of [
    "steal_data",
    "spy",
    "hidden_port",
    "scam",
  ] as const) {
    await assert.rejects(
      startHack(attacker.id, {
        hackType,
        targetId: holder.id,
        targetKind: "player",
      }),
      { code: "NEWBIE_PROTECTED" },
    );
  }
  const counter = await startHack(attacker.id, {
    hackType: "counter_hack",
    targetId: holder.id,
    targetKind: "player",
  });
  await cancelHack(attacker.id, counter.id);

  // 50 data received as a gift keep the shield.
  const gifted = await makeAccount();
  await giveData(attacker, 50);
  await sendMail(attacker.id, {
    toNick: gifted.nick,
    title: "Gift",
    body: "Data for you",
    dataSubjectKind: "npc",
    dataSubjectId: HARDENED_RACK_NPC_ID,
    dataQty: 50,
  });
  const mail = (await getMailStatus(gifted.id)).inbox.find(
    (m) => m.title === "Gift",
  );
  assert.ok(mail);
  await markMailRead(gifted.id, mail.id);
  await downloadMailAttachments(gifted.id, mail.id);
  assert.equal((await state(gifted)).used, 50);
  assert.equal(await isProtected(gifted), true);

  // 50 bought data keep the shield.
  const buyer = await makeAccount();
  const listing = await createMarketListing(
    attacker.id,
    await giveData(attacker, 50),
    1000,
  );
  await buyMarketListing(buyer.id, listing.id);
  assert.equal((await state(buyer)).used, 50);
  assert.equal(await isProtected(buyer), true);

  // Every upgrade at level 4 keeps the shield. Any one at level 5 ends it
  // for good, as soon as the upgrade is bought.
  for (const axis of AXES) {
    const who = await makeAccount();
    await setLevels(who, NEWBIE_SERVER_LEVEL_EXIT - 1);
    assert.equal(await isProtected(who), true, "all upgrades at level 4");
    const bought = await upgradeServerAxis(who.id, axis);
    assert.equal(bought.levelAfter, NEWBIE_SERVER_LEVEL_EXIT);
    assert.equal((await state(who)).ended, true, `${axis} stores the end`);
    assert.equal(await isProtected(who), false);
    await setLevels(who, 1);
    assert.equal(await isProtected(who), false, "stays lost");
  }

  // Levels already stored before this rule are read by every path.
  const stored = await makeAccount();
  await setLevels(stored, 1);
  await pool.query(
    `UPDATE player_state SET loot_level = 5 WHERE account_id = $1`,
    [stored.id],
  );
  await assertEveryReader(stored, false);
  assert.equal((await state(stored)).ended, true);

  // Lowering levels from Admin does not bring the shield back.
  await pool.query(`UPDATE accounts SET is_admin = TRUE WHERE id = $1`, [
    attacker.id,
  ]);
  const edited = await makeAccount();
  const low = {
    memoryLevel: 1,
    powerLevel: 0,
    speedLevel: 0,
    securityLevel: 0,
    lootLevel: 0,
  };
  await adminSetServerLevels(attacker.id, edited.id, { ...low, speedLevel: 5 });
  await adminSetServerLevels(attacker.id, edited.id, low);
  assert.equal(await isProtected(edited), false);

  // 14 play days end the shield.
  assert.equal(
    await isProtected(await makeAccount(NEWBIE_PROTECTION_DAYS - 1)),
    true,
  );
  const aged = await makeAccount(NEWBIE_PROTECTION_DAYS);
  await assertEveryReader(aged, false);
  assert.equal((await state(aged)).ended, true);

  console.log("newbie shield smoke ok");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.query(`DELETE FROM accounts WHERE id = ANY($1::uuid[])`, [
      accounts,
    ]);
    await pool.end();
    process.exit(process.exitCode ?? 0);
  });

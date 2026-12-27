import "dotenv/config";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { createSessionToken, hashPassword, hashToken } from "../auth/crypto.js";
import { COOKIE_NAME } from "../auth/session.js";
import { pool } from "../db/pool.js";
import { markGamberoTutorialDone } from "./gamberoUnlock.js";

interface Account {
  id: string;
  nick: string;
  cookie: string;
}
const accounts: string[] = [];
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

async function main() {
  const database = new URL(process.env.DATABASE_URL ?? "");
  if (!["localhost", "127.0.0.1"].includes(database.hostname)) {
    throw new Error("run only against a local database");
  }
  passwordHash = await hashPassword("local-virus-test-password");
  const seller = await makeAccount();
  const buyer = await makeAccount();
  const victim = await makeAccount();
  const report = await makeAccount();
  const newbie = await makeAccount(true);

  for (const who of [seller, buyer]) {
    await pool.query(
      `INSERT INTO data_packets (owner_account_id, subject_kind, subject_id, subject_label, qty, source, usable_for_scam_sale, still_occupies_memory)
       VALUES ($1, 'npc', 'npc-duna-the-dog', 'DunaTheDog', 40000, 'steal', TRUE, TRUE)`,
      [who.id],
    );
    await pool.query(
      `UPDATE player_state SET memory_used = 40000 WHERE account_id = $1`,
      [who.id],
    );
  }
  for (const [who, card, qty] of [
    [seller, "yard-yardbirds-01", 4],
    [seller, "yard-yardbirds-03", 1],
    [buyer, "yard-yardbirds-02", 1],
    [report, "yard-yardbirds-06", 4],
  ] as const) {
    await pool.query(
      `INSERT INTO amarket_holdings (account_id, card_id, qty, listed_qty) VALUES ($1, $2, $3, 0)`,
      [who.id, card, qty],
    );
  }
  const listed = await pool.query<{ id: string }>(
    `INSERT INTO viruses (creator_account_id, owner_account_id, virus_type, status, listing_price, listing_expires_at)
     VALUES ($1, $1, 'data_siphon', 'listed_market', 50000, now() + interval '7 days') RETURNING id`,
    [report.id],
  );
  await pool.query(
    `INSERT INTO viruses (creator_account_id, owner_account_id, virus_type, status, craft_started_at, craft_ends_at)
     VALUES ($1, $1, 'dull_hack', 'crafting', now(), now() + interval '1 day')`,
    [report.id],
  );
  writeFileSync(
    "/tmp/virus-browser-accounts.json",
    JSON.stringify({
      seller,
      buyer,
      victim,
      report,
      newbie,
      listed: listed.rows[0]!.id,
    }),
  );
  await pool.end();
  process.exit(0);
}
void main();

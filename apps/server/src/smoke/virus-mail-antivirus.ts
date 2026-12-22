/**
 * Mail, Virus, Antivirus: install, craft data gate, mail send, scan pricing.
 */
import "dotenv/config";
import {
  ANTIVIRUS_PRICE,
  MAIL_PRICE,
  VIRUS_CREATE_DATA_COST,
  VIRUS_PRICE,
} from "@h4ck/shared";
import { hashPassword } from "../auth/crypto.js";
import { pool } from "../db/pool.js";
import { getAntivirusStatus } from "../economy/antivirus.js";
import { getMailStatus, sendMail } from "../economy/mail.js";
import { installStoreApp } from "../economy/store.js";
import {
  completeDueVirusWork,
  getVirusStatus,
  startVirusCraft,
} from "../economy/virus.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function makeAccount(tag: string): Promise<{ id: string; nick: string }> {
  const stamp = `${Date.now()}`.slice(-8);
  const email = `smoke-vma-${tag}-${stamp}@example.com`;
  const nick = `vma${tag}${stamp}`.slice(0, 20);
  const passwordHash = await hashPassword("smoketest-password");
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash)
     VALUES ($1, $2)
     RETURNING id`,
    [email, passwordHash],
  );
  const id = rows[0]!.id;
  await pool.query(`INSERT INTO player_state (account_id, money) VALUES ($1, 0)`, [
    id,
  ]);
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
  return { id, nick };
}

async function fund(accountId: string, money: number): Promise<void> {
  await pool.query(`UPDATE player_state SET money = $2 WHERE account_id = $1`, [
    accountId,
    money,
  ]);
}

async function main() {
  const a = await makeAccount("a");
  const b = await makeAccount("b");
  await fund(a.id, 1_000_000);
  await fund(b.id, 1_000_000);

  const mailInstall = await installStoreApp(a.id, "mail");
  assert(mailInstall.paid === MAIL_PRICE, "Mail is free");
  await installStoreApp(b.id, "mail");

  const virusInstall = await installStoreApp(a.id, "virus");
  assert(virusInstall.paid === VIRUS_PRICE, "Virus Store price");
  const avInstall = await installStoreApp(a.id, "antivirus");
  assert(avInstall.paid === ANTIVIRUS_PRICE, "Antivirus Store price");
  await installStoreApp(a.id, "amarket");

  let craftBlocked = false;
  try {
    await startVirusCraft(a.id, "data_siphon");
  } catch {
    craftBlocked = true;
  }
  assert(craftBlocked, "craft needs 5000 data");

  await pool.query(
    `UPDATE player_state SET memory_cap = 10000, memory_used = $2 WHERE account_id = $1`,
    [a.id, VIRUS_CREATE_DATA_COST],
  );
  await pool.query(
    `INSERT INTO data_packets (
       owner_account_id, subject_kind, subject_id, subject_label,
       qty, source, usable_for_scam_sale, still_occupies_memory
     ) VALUES ($1, 'npc', 'npc-duna-the-dog', 'DunaTheDog', $2, 'steal', TRUE, TRUE)`,
    [a.id, VIRUS_CREATE_DATA_COST],
  );
  const crafted = await startVirusCraft(a.id, "data_siphon");
  assert(crafted.crafting.length === 1, "craft started");
  await pool.query(
    `UPDATE viruses SET craft_ends_at = now() - interval '1 second'
     WHERE owner_account_id = $1 AND status = 'crafting'`,
    [a.id],
  );
  const finished = await completeDueVirusWork();
  assert(finished >= 1, "craft completed");
  const afterCraft = await getVirusStatus(a.id);
  assert(
    afterCraft.inventory.some((item) => item.status === "ready"),
    "crafted virus is ready",
  );
  const { rows: dropRows } = await pool.query<{ kind: string; detail: { source?: string } }>(
    `SELECT kind, detail FROM amarket_audit_log
     WHERE account_id = $1 AND kind = 'play_drop'`,
    [a.id],
  );
  assert(
    dropRows.every((row) => row.detail.source === "virus_create"),
    "virus craft uses the shared play drop",
  );

  const mail = await sendMail(a.id, {
    toNick: b.nick,
    body: "Hello from smoke",
    money: 25,
  });
  assert(mail.sent.length >= 1, "mail sent");
  const inbox = await getMailStatus(b.id);
  assert(
    inbox.inbox.some((m) => m.body === "Hello from smoke"),
    "mail received",
  );

  const virusStatus = await getVirusStatus(a.id);
  assert(virusStatus.installed, "virus installed");
  const av = await getAntivirusStatus(a.id);
  assert(av.installed, "antivirus installed");
  assert(av.scanCostNow != null && av.scanCostNow > 0, "scan has a price");

  console.log("virus-mail-antivirus smoke ok");
  await pool.end();
}

main().catch(async (err) => {
  console.error(err);
  await pool.end();
  process.exit(1);
});

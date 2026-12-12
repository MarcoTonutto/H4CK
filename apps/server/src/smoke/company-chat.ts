/**
 * Player-company group chat: send/list, unread cursor, shell exclusion.
 */
import "dotenv/config";
import {
  COMPANY_CHAT_HISTORY_LIMIT,
  COMPANY_CHAT_MESSAGE_MAX,
  ENTREPENIOUR_PRICE,
  SYNDICATE_CHAT_HISTORY_BASE,
  isMessageNotificationKind,
  isShellExcludedNotificationKind,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import { foundCompany } from "../economy/entrepeniour.js";
import {
  getCompanyChatStatus,
  listCompanyChat,
  markCompanyChatRead,
  sendCompanyChatMessage,
} from "../economy/companyChat.js";
import { installStoreApp } from "../economy/store.js";
import { upsertMyProfile } from "../social/profile.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function makeAccount(tag: string, money: number): Promise<string> {
  const stamp = `${Date.now()}`.slice(-8);
  const email = `smoke-cchat-${tag}-${stamp}@example.com`;
  const passwordHash = await hashPassword("smoketest-password");
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash)
     VALUES ($1, $2)
     RETURNING id`,
    [email, passwordHash],
  );
  const id = rows[0]!.id;
  await pool.query(
    `INSERT INTO player_state (account_id, money) VALUES ($1, $2)`,
    [id, money],
  );
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0)`,
    [id],
  );
  await upsertMyProfile(id, `Cc${tag}${stamp}`.slice(0, 24));
  return id;
}

async function main() {
  assert(
    COMPANY_CHAT_HISTORY_LIMIT === SYNDICATE_CHAT_HISTORY_BASE,
    "company history = Cipher base",
  );
  assert(COMPANY_CHAT_MESSAGE_MAX === 500, "same message max as DM");
  assert(
    !isMessageNotificationKind("company_chat_message"),
    "company chat not in Messages tray",
  );
  assert(
    isShellExcludedNotificationKind("company_chat_message"),
    "company chat excluded from shell trays",
  );

  const owner = await makeAccount("O", ENTREPENIOUR_PRICE + 50_000);
  const hire = await makeAccount("H", 5_000);
  await installStoreApp(owner, "entrepeniour");
  const stamp = `${Date.now()}`.slice(-6);
  const company = await foundCompany(owner, {
    name: `ChatCo ${stamp}`,
    nationId: "domo",
    sectorId: "software",
  });

  // Hire second employee directly (avoid WorkWorkWork paths).
  await pool.query(
    `INSERT INTO company_employees
       (company_id, account_id, productivity, is_founder, daily_salary)
     VALUES ($1, $2, 20, FALSE, 100)`,
    [company.id, hire],
  );

  const empty = await getCompanyChatStatus(hire);
  assert(empty.inCompany === true, "hire in company");
  assert(empty.companyId === company.id, "company id");
  assert(empty.chatUnreadCount === 0, "no unread yet");

  const outsider = await makeAccount("X", 1000);
  const outStatus = await getCompanyChatStatus(outsider);
  assert(outStatus.inCompany === false, "outsider not in company");

  const sent = await sendCompanyChatMessage(owner, "hello company");
  assert(sent.message.body === "hello company", "body");
  assert(sent.message.companyId === company.id, "message company");
  assert(
    typeof sent.message.senderAvatarUrl === "string" &&
      sent.message.senderAvatarUrl.length > 0,
    "avatar url",
  );
  assert(sent.recipientIds.includes(hire), "hire is recipient");
  assert(
    (await getCompanyChatStatus(hire)).chatUnreadCount === 1,
    "hire unread 1",
  );

  const listed = await listCompanyChat(hire);
  assert(listed.messages.length >= 1, "hire sees message");
  assert(listed.messages.some((m) => m.body === "hello company"), "body listed");
  assert(
    (await getCompanyChatStatus(hire)).chatUnreadCount === 0,
    "list marks read",
  );

  await sendCompanyChatMessage(hire, "ack");
  assert(
    (await getCompanyChatStatus(owner)).chatUnreadCount === 1,
    "owner unread after hire send",
  );
  await markCompanyChatRead(owner);
  assert(
    (await getCompanyChatStatus(owner)).chatUnreadCount === 0,
    "owner mark read",
  );

  console.log(
    JSON.stringify(
      {
        ok: true,
        companyId: company.id,
        historyLimit: COMPANY_CHAT_HISTORY_LIMIT,
      },
      null,
      2,
    ),
  );
  console.log("SMOKE OK: company-chat");
  await pool.end();
}

main().catch(async (err) => {
  console.error(err);
  try {
    await pool.end();
  } catch {
    /* ignore */
  }
  process.exit(1);
});

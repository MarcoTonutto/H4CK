/**
 * Local smoke: OS notification persistence + WS push for chat / hack / salary.
 */
import "dotenv/config";
import { createServer } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import type { OsNotification, WsServerMessage } from "@h4ck/shared";
import { POLICE_LOCK_BASE_MS } from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import { installStoreApp } from "../economy/store.js";
import { takeJob } from "../economy/salary.js";
import { forceCompleteJob, startHack } from "../h4ck/service.js";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notifyChatMessage,
} from "../notifications/service.js";
import {
  openConversationWithNick,
  sendMessage,
} from "../social/chat.js";
import { upsertMyProfile } from "../social/profile.js";
import { registerSocket, unregisterSocket } from "../realtime/hub.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function createAccount(email: string): Promise<string> {
  const passwordHash = await hashPassword("smoketest-password");
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash)
     VALUES ($1, $2)
     RETURNING id`,
    [email, passwordHash],
  );
  const accountId = rows[0]!.id;
  await pool.query(`INSERT INTO player_state (account_id) VALUES ($1)`, [
    accountId,
  ]);
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0)`,
    [accountId],
  );
  return accountId;
}

function waitForMessage(
  socket: WebSocket,
  predicate: (msg: WsServerMessage) => boolean,
  timeoutMs = 4000,
): Promise<WsServerMessage> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error("WS message timeout"));
    }, timeoutMs);

    function onMessage(raw: WebSocket.RawData) {
      let parsed: WsServerMessage;
      try {
        parsed = JSON.parse(String(raw)) as WsServerMessage;
      } catch {
        return;
      }
      if (predicate(parsed)) {
        cleanup();
        resolve(parsed);
      }
    }

    function cleanup() {
      clearTimeout(timer);
      socket.off("message", onMessage);
    }

    socket.on("message", onMessage);
  });
}

async function main() {
  const stamp = Date.now();
  const nickA = `NotA${stamp}`;
  const nickB = `NotB${stamp}`;
  const a = await createAccount(`smoke-notif-a-${stamp}@example.com`);
  const b = await createAccount(`smoke-notif-b-${stamp}@example.com`);

  await upsertMyProfile(a, nickA, "alpha");
  await upsertMyProfile(b, nickB, "alpha");

  // --- Chat → OS notification over WS ---
  const httpServer = createServer();
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  const port = (httpServer.address() as { port: number }).port;
  const wss = new WebSocketServer({ server: httpServer });

  const serverSocketPromise = new Promise<WebSocket>((resolve) => {
    wss.on("connection", (socket: WebSocket) => {
      registerSocket(b, socket);
      socket.on("close", () => unregisterSocket(b, socket));
      resolve(socket);
    });
  });

  const client = new WebSocket(`ws://127.0.0.1:${port}`);
  await new Promise<void>((resolve, reject) => {
    client.once("open", () => resolve());
    client.once("error", reject);
  });
  await serverSocketPromise;

  const conv = await openConversationWithNick(a, nickB);
  const { message } = await sendMessage(a, conv.id, "ping from smoke");
  const pending = waitForMessage(
    client,
    (m) => m.type === "notification" && m.notification.kind === "chat_message",
  );
  await notifyChatMessage(b, {
    conversationId: conv.id,
    senderNick: nickA,
    body: message.body,
    messageId: message.id,
  });
  const pushed = (await pending) as {
    type: "notification";
    notification: OsNotification;
  };
  assert(pushed.notification.href?.app === "userfaces", "chat href app");
  assert(
    pushed.notification.href?.conversationId === conv.id,
    "chat href conversation",
  );

  const listed = await listNotifications(b);
  assert(listed.unreadCount >= 1, "unread after chat");
  assert(
    listed.notifications.some((n) => n.kind === "chat_message"),
    "chat in log",
  );

  const marked = await markNotificationRead(b, pushed.notification.id);
  assert(marked?.readAt, "marked read");
  await markAllNotificationsRead(b);

  client.close();
  wss.close();
  await new Promise<void>((resolve) => httpServer.close(() => resolve()));

  // --- Hack complete notification ---
  await installStoreApp(a, "h4ck");
  await installStoreApp(a, "moneybank");
  await pool.query(
    `UPDATE player_state SET money = 5000 WHERE account_id = $1`,
    [a],
  );
  const job = await startHack(a, {
    hackType: "steal_data",
    targetId: "npc-cafe-wifi",
    targetKind: "npc",
  });
  assert(job.status === "running", "hack started");
  const done = await forceCompleteJob(a, "succeeded");
  assert(done.status === "succeeded", "hack succeeded");
  const afterHack = await listNotifications(a);
  assert(
    afterHack.notifications.some((n) => n.kind === "hack_complete"),
    "hack notification logged",
  );

  // --- Salary notification ---
  await installStoreApp(a, "workworkwork");
  await takeJob(a, "software_engineer");
  const afterSalary = await listNotifications(a);
  assert(
    afterSalary.notifications.some((n) => n.kind === "salary"),
    "salary notification logged",
  );

  // --- Police lock tripwire (tracking full) ---
  await pool.query(
    `UPDATE player_state SET tracking = 0.95, police_lock_until = NULL
     WHERE account_id = $1`,
    [a],
  );
  await startHack(a, {
    hackType: "steal_data",
    targetId: "npc-cafe-wifi",
    targetKind: "npc",
  });
  const failed = await forceCompleteJob(a, "failed");
  assert(failed.status === "failed", "forced fail");
  const { rows: lockRows } = await pool.query<{
    police_lock_until: Date | null;
    tracking: number;
  }>(
    `SELECT police_lock_until, tracking FROM player_state WHERE account_id = $1`,
    [a],
  );
  assert(lockRows[0]?.police_lock_until, "police lock set");
  assert(Number(lockRows[0]!.tracking) === 0, "tracking reset after lock");
  const until = lockRows[0]!.police_lock_until!.getTime();
  assert(
    until > Date.now() + POLICE_LOCK_BASE_MS - 60_000,
    "lock roughly base duration",
  );
  const afterPolice = await listNotifications(a);
  assert(
    afterPolice.notifications.some((n) => n.kind === "police_lock"),
    "police notification logged",
  );

  console.log("SMOKE OK: notifications (chat + hack + salary + police)");
  console.log(
    JSON.stringify(
      {
        chatWs: true,
        hackComplete: true,
        salary: true,
        policeLock: true,
        apiLog: true,
      },
      null,
      2,
    ),
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });

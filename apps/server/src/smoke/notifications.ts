/**
 * Local smoke: OS notification persistence + WS push for chat / hack / salary.
 */
import "dotenv/config";
import { createServer } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import type { OsNotification, WsServerMessage } from "@h4ck/shared";
import { CHAT_SEND_MIN_INTERVAL_MS, POLICE_LOCK_BASE_MS } from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import { installStoreApp } from "../economy/store.js";
import { takeJob } from "../economy/salary.js";
import { forceCompleteJob, startHack } from "../h4ck/service.js";
import {
  listNotifications,
  listUnreadCatchup,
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
import { markGamberoTutorialDone } from "./gamberoUnlock.js";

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

  const conv = await openConversationWithNick(a, nickB);
  const { message: offlineMessage } = await sendMessage(
    a,
    conv.id,
    "offline ping from smoke",
  );

  // --- Offline: persist even with no WS session for recipient ---
  const offlineNotif = await notifyChatMessage(b, {
    conversationId: conv.id,
    senderNick: nickA,
    body: offlineMessage.body,
    messageId: offlineMessage.id,
  });
  assert(offlineNotif.href?.app === "userfaces", "offline chat href app");
  assert(
    offlineNotif.href?.conversationId === conv.id,
    "offline chat href conversation",
  );

  const offlineListed = await listNotifications(b);
  assert(offlineListed.unreadCount >= 1, "unread while offline");
  assert(
    offlineListed.notifications.some((n) => n.id === offlineNotif.id),
    "offline chat in durable log",
  );

  const catchupBeforeConnect = await listUnreadCatchup(b, 5);
  assert(
    catchupBeforeConnect.notifications.some((n) => n.id === offlineNotif.id),
    "catch-up lists offline unread",
  );
  assert(catchupBeforeConnect.unreadCount >= 1, "catch-up unread count");

  // --- Online: WS catch-up on connect + live push ---
  const httpServer = createServer();
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  const port = (httpServer.address() as { port: number }).port;
  const wss = new WebSocketServer({ server: httpServer });
  let client: WebSocket | null = null;

  try {
    const serverSocketPromise = new Promise<WebSocket>((resolve) => {
      wss.on("connection", (socket: WebSocket) => {
        registerSocket(b, socket);
        socket.on("close", () => unregisterSocket(b, socket));
        // Mirror production: push catch-up on connect
        void listUnreadCatchup(b, 5).then((catchup) => {
          socket.send(
            JSON.stringify({
              type: "notifications.catchup",
              notifications: catchup.notifications,
              unreadCount: catchup.unreadCount,
            }),
          );
        });
        resolve(socket);
      });
    });

    client = new WebSocket(`ws://127.0.0.1:${port}`);
    await new Promise<void>((resolve, reject) => {
      client!.once("open", () => resolve());
      client!.once("error", reject);
    });
    await serverSocketPromise;

    const catchupMsg = (await waitForMessage(
      client,
      (m) => m.type === "notifications.catchup",
    )) as Extract<WsServerMessage, { type: "notifications.catchup" }>;
    assert(
      catchupMsg.notifications.some((n) => n.id === offlineNotif.id),
      "WS catch-up includes offline DM",
    );
    assert(catchupMsg.unreadCount >= 1, "WS catch-up unread");

    await new Promise((r) => setTimeout(r, CHAT_SEND_MIN_INTERVAL_MS + 20));
    const { message } = await sendMessage(a, conv.id, "online ping from smoke");
    const pending = waitForMessage(
      client,
      (m) =>
        m.type === "notification" && m.notification.kind === "chat_message",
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
    assert(listed.unreadMessages >= 2, "unread messages after offline+online chat");
    assert(
      listed.notifications.some((n) => n.kind === "chat_message"),
      "chat in log",
    );

    const messagesOnly = await listNotifications(b, 40, "messages");
    assert(
      messagesOnly.notifications.every((n) => n.kind === "chat_message"),
      "messages channel is chat-only",
    );
    assert(
      messagesOnly.unreadCount === messagesOnly.unreadMessages,
      "messages channel unread matches unreadMessages",
    );

    const alertsOnly = await listNotifications(b, 40, "alerts");
    assert(
      alertsOnly.notifications.every((n) => n.kind !== "chat_message"),
      "alerts channel excludes chat",
    );

    const marked = await markNotificationRead(b, pushed.notification.id);
    assert(marked?.readAt, "marked read");
    await markAllNotificationsRead(b, "messages");
  } finally {
    client?.close();
    wss.close();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  }

  // --- Hack complete notification ---
  await pool.query(
    `UPDATE player_state SET money = 5000 WHERE account_id = $1`,
    [a],
  );
  await markGamberoTutorialDone(a);
  await installStoreApp(a, "h4ck");
  await installStoreApp(a, "moneybank");
  const job = await startHack(a, {
    hackType: "steal_data",
    targetId: "npc-cafe-wifi",
    targetKind: "npc",
  });
  assert(job.status === "running", "hack started");
  const done = await forceCompleteJob(a, "succeeded");
  assert(done.status === "succeeded", "hack succeeded");
  const afterHack = await listNotifications(a, 40, "alerts");
  assert(
    afterHack.notifications.some((n) => n.kind === "hack_complete"),
    "hack notification logged",
  );

  // --- Salary notification (from ledger, single salary kind) ---
  await installStoreApp(a, "workworkwork");
  await takeJob(a, "software_engineer");
  const afterSalary = await listNotifications(a, 40, "alerts");
  const salaryRows = afterSalary.notifications.filter((n) => n.kind === "salary");
  assert(salaryRows.length >= 1, "salary notification logged from ledger");
  assert(
    !afterSalary.notifications.some(
      (n) =>
        n.kind === "money_move" &&
        n.meta &&
        (n.meta.ledgerKind === "salary_full" ||
          n.meta.ledgerKind === "salary_partial"),
    ),
    "salary not duplicated as money_move",
  );

  // --- Store spend → money_move alert (paid non-tutorial app) ---
  await pool.query(
    `UPDATE player_state SET money = money + 25000 WHERE account_id = $1`,
    [a],
  );
  await installStoreApp(a, "aiagents");
  const afterStore = await listNotifications(a, 40, "alerts");
  assert(
    afterStore.notifications.some(
      (n) =>
        n.kind === "money_move" &&
        n.meta?.ledgerKind === "store_install",
    ),
    "store install money_move logged",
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
  assert(
    Number(lockRows[0]!.tracking) === 0.5,
    "tracking half after police raid",
  );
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

  console.log(
    "SMOKE OK: notifications (channels + money ledger + offline catch-up + chat + hack + salary + police)",
  );
  console.log(
    JSON.stringify(
      {
        offlinePersist: true,
        catchupWs: true,
        chatWs: true,
        messageChannel: true,
        alertChannel: true,
        hackComplete: true,
        salaryFromLedger: true,
        moneyMoveStore: true,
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

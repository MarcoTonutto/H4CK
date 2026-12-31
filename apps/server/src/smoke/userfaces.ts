/**
 * Local smoke for UserFaces: unique nick, DM chat, mute/block/report.
 */
import "dotenv/config";
import { createServer } from "node:http";
import { WebSocket } from "ws";
import {
  CHAT_SEND_MIN_INTERVAL_MS,
  PLAYER_AVATAR_GALLERY,
  isPlayerAvatarGalleryId,
  resolvePlayerAvatarUrl,
  type ChatMessage,
  type WsServerMessage,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import {
  clearChatRateLimitsForTests,
  listMessages,
  openConversationWithNick,
  sendMessage,
} from "../social/chat.js";
import {
  getMeStatus,
  getProfileByNick,
  upsertMyProfile,
} from "../social/profile.js";
import {
  getPublicProfileForViewer,
  searchPublicProfiles,
} from "../social/profileView.js";
import { upsertSpyIntelSnapshot } from "../social/intelUnlock.js";
import { startHack, forceCompleteJob } from "../h4ck/service.js";
import {
  addToPersonList,
  listPersonList,
  removeFromPersonList,
} from "../social/personLists.js";
import {
  blockNick,
  isBlockedEitherWay,
  muteNick,
  reportNick,
  unmuteNick,
} from "../social/relations.js";
import { registerSocket, sendToAccount, unregisterSocket } from "../realtime/hub.js";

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
  timeoutMs = 3000,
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
  const aliceId = await createAccount(`smoke-uf-a-${stamp}@example.com`);
  const bobId = await createAccount(`smoke-uf-b-${stamp}@example.com`);

  const aliceNick = `Alice_UF_${stamp}`;
  const bobNick = `Bob_UF_${stamp}`;

  // Nick claim + uniqueness
  const alice = await upsertMyProfile(aliceId, aliceNick, "hi from alice");
  assert(alice.nick === aliceNick, "alice nick");
  let taken = false;
  try {
    await upsertMyProfile(bobId, aliceNick.toLowerCase(), "clash");
  } catch (err) {
    taken =
      err instanceof Error &&
      "code" in err &&
      (err as { code: string }).code === "NICK_TAKEN";
  }
  assert(taken, "case-insensitive nick UNIQUE");

  const bob = await upsertMyProfile(bobId, bobNick, "bob here");
  assert(
    (await getProfileByNick(bobNick.toLowerCase()))?.accountId === bobId,
    "lookup nick",
  );

  const me = await getMeStatus(aliceId);
  assert(me.profile?.nick === aliceNick, "me profile");
  assert(me.feedAvailable === true, "showcase feed is available");
  assert(Boolean(me.profile?.avatarUrl), "avatar url on me");
  assert(me.profile?.avatarId == null, "default avatar id null");

  assert(PLAYER_AVATAR_GALLERY.length === 51, "gallery has 51");
  assert(isPlayerAvatarGalleryId("classic-01"), "classic-01 valid");
  assert(isPlayerAvatarGalleryId("mixed-11"), "mixed-11 valid");
  assert(!isPlayerAvatarGalleryId("classic-99"), "classic-99 invalid");
  assert(!isPlayerAvatarGalleryId("mixed-12"), "mixed-12 invalid");
  const withPick = await upsertMyProfile(
    aliceId,
    aliceNick,
    "alice bio",
    "hacker-03",
  );
  assert(withPick.avatarId === "hacker-03", "avatar id saved");
  assert(
    withPick.avatarUrl === resolvePlayerAvatarUrl(aliceNick, "hacker-03"),
    "avatar url from gallery",
  );
  const peerSees = await getPublicProfileForViewer(bobId, aliceNick);
  assert(
    peerSees.avatarUrl === resolvePlayerAvatarUrl(aliceNick, "hacker-03"),
    "peer sees gallery avatar",
  );
  let badAvatar = false;
  try {
    await upsertMyProfile(aliceId, aliceNick, "alice bio", "nope-01");
  } catch (err: unknown) {
    badAvatar =
      err instanceof Error &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code: string }).code === "INVALID_AVATAR";
  }
  assert(badAvatar, "rejects unknown avatar id");

  // Live avatar push via hub (same envelope PUT /api/userfaces/me emits)
  {
    const avatarHttp = createServer();
    await new Promise<void>((resolve) => avatarHttp.listen(0, resolve));
    const avatarPort = (avatarHttp.address() as { port: number }).port;
    const { WebSocketServer } = await import("ws");
    const avatarWss = new WebSocketServer({ server: avatarHttp });
    const aliceSocketPromise = new Promise<WebSocket>((resolve) => {
      avatarWss.on("connection", (socket: WebSocket) => {
        registerSocket(aliceId, socket);
        socket.on("close", () => unregisterSocket(aliceId, socket));
        resolve(socket);
      });
    });
    const aliceClient = new WebSocket(`ws://127.0.0.1:${avatarPort}`);
    await new Promise<void>((resolve, reject) => {
      aliceClient.once("open", () => resolve());
      aliceClient.once("error", reject);
    });
    await aliceSocketPromise;
    const waitProfile = waitForMessage(
      aliceClient,
      (m) => m.type === "userfaces.profile",
    );
    sendToAccount(aliceId, {
      type: "userfaces.profile",
      nick: withPick.nick,
      avatarUrl: withPick.avatarUrl ?? "",
      avatarId: withPick.avatarId ?? null,
    });
    const profilePush = (await waitProfile) as {
      type: "userfaces.profile";
      nick: string;
      avatarUrl: string;
      avatarId: string | null;
    };
    assert(profilePush.nick === aliceNick, "profile push nick");
    assert(
      profilePush.avatarUrl === resolvePlayerAvatarUrl(aliceNick, "hacker-03"),
      "profile push avatar url",
    );
    assert(profilePush.avatarId === "hacker-03", "profile push avatar id");
    aliceClient.close();
    avatarWss.close();
    await new Promise<void>((resolve) => avatarHttp.close(() => resolve()));
  }

  // Public profile privacy: peer cannot see hidden intel without unlock
  await pool.query(
    `UPDATE player_state
     SET money = 4242, memory_used = 7, has_server = true,
         memory_level = 1, power_level = 1, speed_level = 3, security_level = 4
     WHERE account_id = $1`,
    [bobId],
  );
  const locked = await getPublicProfileForViewer(aliceId, bobNick);
  assert(locked.kind === "player", "peer profile kind");
  assert(locked.intel.unlocked === false, "peer intel locked");
  assert(locked.intel.values == null, "peer intel values omitted");

  const selfView = await getPublicProfileForViewer(bobId, bobNick);
  assert(selfView.isSelf === true, "self view");
  assert(selfView.intel.unlocked === true, "self intel unlocked");
  assert(selfView.intel.values?.money === "4242", "self money");
  assert(selfView.intel.values?.dataQty === 7, "self data");
  assert(selfView.intel.values?.hasServer === true, "self server");
  const selfUpgrades = selfView.intel.values?.serverUpgrades ?? [];
  assert(selfUpgrades.length === 5, "self server upgrade count");
  assert(
    selfUpgrades.find((u) => u.id === "memory")?.name === "Disk" &&
      selfUpgrades.find((u) => u.id === "memory")?.level === 1,
    "self Disk level",
  );
  assert(
    selfUpgrades.find((u) => u.id === "power")?.name === "CPU" &&
      selfUpgrades.find((u) => u.id === "power")?.level === 1,
    "self CPU level",
  );
  assert(
    selfUpgrades.find((u) => u.id === "speed")?.name === "Bandwidth" &&
      selfUpgrades.find((u) => u.id === "speed")?.level === 3,
    "self Bandwidth level",
  );
  assert(
    selfUpgrades.find((u) => u.id === "security")?.name === "Firewall" &&
      selfUpgrades.find((u) => u.id === "security")?.level === 4,
    "self Firewall level",
  );
  assert(
    selfUpgrades.find((u) => u.id === "loot")?.name === "Data Yield" &&
      selfUpgrades.find((u) => u.id === "loot")?.level === 0,
    "self Data Yield level",
  );

  await upsertSpyIntelSnapshot(aliceId, "player", bobId, {
    money: "4242",
    hasServer: true,
    serverUpgrades: selfUpgrades,
    agentCount: 0,
    dataQty: 7,
  });
  const unlocked = await getPublicProfileForViewer(aliceId, bobNick);
  assert(unlocked.intel.unlocked === true, "unlock grants intel");
  assert(unlocked.intel.values?.money === "4242", "unlocked money");
  assert(Boolean(unlocked.intel.snappedAt), "snapshot date present");
  assert(
    unlocked.intel.values?.serverUpgrades?.find((u) => u.id === "speed")
      ?.level === 3,
    "unlocked Bandwidth level from snapshot",
  );

  // Live money change must not leak through an old snapshot
  await pool.query(
    `UPDATE player_state SET money = 99999 WHERE account_id = $1`,
    [bobId],
  );
  const stillSnap = await getPublicProfileForViewer(aliceId, bobNick);
  assert(stillSnap.intel.values?.money === "4242", "snapshot not live");
  const npcHits = await searchPublicProfiles("Duna");
  assert(
    npcHits.some((h) => h.nick === "DunaTheDog"),
    "search finds DunaTheDog NPC",
  );
  const midNpc = await searchPublicProfiles(bobNick.slice(1, 4));
  assert(
    midNpc.some((h) => h.kind === "player" && h.nick === bobNick),
    "player search matches contains (not only prefix)",
  );
  const duna = await getPublicProfileForViewer(aliceId, "DunaTheDog");
  assert(duna.kind === "npc", "npc profile");
  assert(duna.intel.unlocked === false, "npc intel locked by default");
  assert(duna.bio.length > 0, "npc bio");
  assert(duna.spy != null, "spy offer on npc");
  assert(duna.canMessage === false, "NPC (non-Gambero) cannot message");
  assert(locked.canMessage === true, "other player canMessage true");

  // Spy job: needs H4CK only (no held-data gate); success writes snapshot; notifies peer
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'h4ck', 0)
     ON CONFLICT DO NOTHING`,
    [aliceId],
  );
  // Newbie shield must hide/disable Spy offer before startHack would 403.
  const shieldedSpy = await getPublicProfileForViewer(aliceId, bobNick);
  assert(shieldedSpy.spy.available === false, "spy offer blocked while newbie");
  assert(
    Boolean(shieldedSpy.spy.reason && /newbie/i.test(shieldedSpy.spy.reason)),
    "spy offer shows newbie shield reason",
  );
  // Lift newbie shield so Spy can land.
  await pool.query(
    `UPDATE player_state SET memory_used = 50, newbie_shield_ended = TRUE WHERE account_id = $1`,
    [bobId],
  );
  const heldBeforeSpy = await pool.query<{ n: string }>(
    `SELECT COALESCE(SUM(qty),0)::text AS n FROM data_packets
     WHERE owner_account_id = $1 AND still_occupies_memory`,
    [aliceId],
  );
  assert(heldBeforeSpy.rows[0]!.n === "0", "spy starts with zero held data");
  const spyJob = await startHack(aliceId, {
    hackType: "spy",
    targetId: bobId,
    targetKind: "player",
  });
  assert(spyJob.hackType === "spy", "spy job type");
  assert(spyJob.successChance <= 0.95, "spy chance capped");
  await forceCompleteJob(aliceId, "succeeded");
  const heldAfterSpy = await pool.query<{ n: string }>(
    `SELECT COALESCE(SUM(qty),0)::text AS n FROM data_packets
     WHERE owner_account_id = $1 AND still_occupies_memory`,
    [aliceId],
  );
  assert(heldAfterSpy.rows[0]!.n === "0", "spy never creates or consumes data");
  const afterSpy = await getPublicProfileForViewer(aliceId, bobNick);
  assert(afterSpy.intel.unlocked === true, "spy unlocks");
  assert(afterSpy.intel.values?.money === "99999", "spy refreshed snapshot");
  assert(
    afterSpy.intel.values?.serverUpgrades?.find((u) => u.id === "security")
      ?.level === 4,
    "spy snapshot keeps Firewall level",
  );
  const { rows: spyNotes } = await pool.query(
    `SELECT id FROM os_notifications
     WHERE account_id = $1 AND kind = 'spy_probe'`,
    [bobId],
  );
  assert(spyNotes.length >= 1, "player target notified on spy");

  // Spy snapshot must keep BIGINT money exact above Number.MAX_SAFE_INTEGER.
  const hugeMoney = "9007199254740993";
  assert(
    String(Number(hugeMoney)) !== hugeMoney,
    "fixture exceeds Number safe integer",
  );
  await pool.query(`UPDATE player_state SET money = $2::bigint WHERE account_id = $1`, [
    bobId,
    hugeMoney,
  ]);
  const spyHuge = await startHack(aliceId, {
    hackType: "spy",
    targetId: bobId,
    targetKind: "player",
  });
  assert(spyHuge.hackType === "spy", "second spy job");
  await forceCompleteJob(aliceId, "succeeded");
  const hugeSnap = await getPublicProfileForViewer(aliceId, bobNick);
  assert(
    hugeSnap.intel.values?.money === hugeMoney,
    "spy snapshot preserves BIGINT money as decimal string",
  );

  // DM chat
  await clearChatRateLimitsForTests();
  const conv = await openConversationWithNick(aliceId, bobNick);
  assert(conv.peerNick === bobNick, "open DM peer");
  const sent = await sendMessage(aliceId, conv.id, "Hello Bob");
  assert(sent.message.body === "Hello Bob", "send body");
  assert(sent.peerId === bobId, "peer id");

  // Rate limit
  let rateLimited = false;
  try {
    await sendMessage(aliceId, conv.id, "too fast");
  } catch (err) {
    rateLimited =
      err instanceof Error &&
      "code" in err &&
      (err as { code: string }).code === "RATE_LIMIT";
  }
  assert(rateLimited, "chat rate limit");

  await new Promise((r) => setTimeout(r, CHAT_SEND_MIN_INTERVAL_MS + 20));
  await clearChatRateLimitsForTests();
  await sendMessage(bobId, conv.id, "Hey Alice");

  const aliceMsgs = await listMessages(aliceId, conv.id);
  assert(aliceMsgs.length === 2, `alice sees 2 msgs, got ${aliceMsgs.length}`);

  // Mute hides peer messages for muted viewer
  await muteNick(aliceId, bobNick);
  await clearChatRateLimitsForTests();
  await sendMessage(bobId, conv.id, "you should not see this");
  const mutedView = await listMessages(aliceId, conv.id);
  assert(
    mutedView.every((m) => m.senderId !== bobId),
    "muted hides peer messages",
  );
  assert(
    mutedView.some((m) => m.body === "Hello Bob"),
    "own messages still visible",
  );
  await unmuteNick(aliceId, bobNick);

  // Block blocks messaging both ways
  await blockNick(aliceId, bobNick);
  assert(await isBlockedEitherWay(aliceId, bobId), "blocked either way");
  await clearChatRateLimitsForTests();
  let blockedSend = false;
  try {
    await sendMessage(bobId, conv.id, "blocked?");
  } catch (err) {
    blockedSend =
      err instanceof Error &&
      "code" in err &&
      (err as { code: string }).code === "BLOCKED";
  }
  assert(blockedSend, "blocked peer cannot send");

  // Report logs
  const report = await reportNick(aliceId, bobNick, "spam", "smoke report");
  assert(Boolean(report.id), "report id");
  const { rows: reportRows } = await pool.query(
    `SELECT id FROM userfaces_reports WHERE id = $1`,
    [report.id],
  );
  assert(reportRows.length === 1, "report persisted");
  // WebSocket delivery smoke (in-process hub + real ws client)
  const httpServer = createServer();
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  const port = (httpServer.address() as { port: number }).port;
  const { WebSocketServer } = await import("ws");
  const wss = new WebSocketServer({ server: httpServer });

  const bobSocketPromise = new Promise<WebSocket>((resolve) => {
    wss.on("connection", (socket: WebSocket) => {
      registerSocket(bobId, socket);
      socket.on("close", () => unregisterSocket(bobId, socket));
      resolve(socket);
    });
  });

  const bobClient = new WebSocket(`ws://127.0.0.1:${port}`);
  await new Promise<void>((resolve, reject) => {
    bobClient.once("open", () => resolve());
    bobClient.once("error", reject);
  });
  await bobSocketPromise;

  // Unblock so we can send again for WS path
  await pool.query(
    `DELETE FROM userfaces_blocks WHERE account_id = $1 AND blocked_account_id = $2`,
    [aliceId, bobId],
  );
  await clearChatRateLimitsForTests();

  const waitPromise = waitForMessage(
    bobClient,
    (m) => m.type === "chat.message",
  );
  const live = await sendMessage(aliceId, conv.id, "ws ping");
  sendToAccount(bobId, { type: "chat.message", message: live.message });
  const delivered = (await waitPromise) as {
    type: "chat.message";
    message: ChatMessage;
  };
  assert(delivered.message.body === "ws ping", "ws delivered body");

  bobClient.close();
  wss.close();
  await new Promise<void>((resolve) => httpServer.close(() => resolve()));

  // Friends (one-way direct add) + private attack targets
  const friendHit = await addToPersonList(aliceId, "friends", bobNick);
  assert(friendHit.nick === bobNick, "friend add returns bob");
  const friends = await listPersonList(aliceId, "friends");
  assert(
    friends.some((f) => f.id === bobId && f.kind === "player"),
    "alice friends list includes bob",
  );
  const bobSeesAliceFriend = await getPublicProfileForViewer(bobId, aliceNick);
  assert(
    bobSeesAliceFriend.isFriend === false,
    "bob does not inherit alice friend flag",
  );
  const aliceSeesBobFriend = await getPublicProfileForViewer(aliceId, bobNick);
  assert(aliceSeesBobFriend.isFriend === true, "alice profile flag isFriend");
  await addToPersonList(aliceId, "friends", "DunaTheDog");
  assert(
    (await listPersonList(aliceId, "friends")).some(
      (f) => f.nick === "DunaTheDog",
    ),
    "can friend NPC persona",
  );
  await removeFromPersonList(aliceId, "friends", bobNick);
  assert(
    !(await listPersonList(aliceId, "friends")).some((f) => f.id === bobId),
    "friend removed",
  );

  await addToPersonList(aliceId, "attack_targets", bobNick);
  await addToPersonList(aliceId, "attack_targets", "CafeWiFi_NPC");
  const targets = await listPersonList(aliceId, "attack_targets");
  assert(
    targets.some((t) => t.id === bobId) &&
      targets.some((t) => t.nick === "CafeWiFi_NPC"),
    "private targets hold player + NPC",
  );
  const bobProfileTargets = await getPublicProfileForViewer(bobId, aliceNick);
  assert(
    bobProfileTargets.isAttackTarget === false,
    "targets list never leaks to other viewers",
  );
  const aliceOnBob = await getPublicProfileForViewer(aliceId, bobNick);
  assert(aliceOnBob.isAttackTarget === true, "owner sees isAttackTarget");
  // Privacy: bob's list stays empty (owner-only rows)
  assert(
    (await listPersonList(bobId, "attack_targets")).length === 0,
    "bob has empty private targets",
  );
  await removeFromPersonList(aliceId, "attack_targets", bobNick);
  assert(
    !(await listPersonList(aliceId, "attack_targets")).some(
      (t) => t.id === bobId,
    ),
    "target removed",
  );

  await pool.query(`DELETE FROM accounts WHERE id = ANY($1::uuid[])`, [
    [aliceId, bobId],
  ]);

  console.log(
    "SMOKE OK: userfaces nick + profiles + privacy + chat + mute/block/report + friends/targets + ws hub",
  );
  console.log(
    JSON.stringify(
      {
        nickUnique: true,
        profilePrivacy: true,
        npcProfiles: true,
        chatDm: true,
        mute: true,
        friendsDirectAdd: true,
        privateTargets: true,
        block: true,
        report: true,
        wsHub: true,
        feed: true,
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

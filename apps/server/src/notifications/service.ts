import type {
  OsNotification,
  OsNotificationChannel,
  OsNotificationHref,
  OsNotificationKind,
} from "@h4ck/shared";
import {
  OS_MESSAGE_NOTIFICATION_KINDS,
  OS_SHELL_EXCLUDED_NOTIFICATION_KINDS,
  isFakeNewserHackType,
  isMessageNotificationKind,
  isShellExcludedNotificationKind,
  formatMoney,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { query } from "../db/pool.js";
import { isAppInstalled } from "../economy/store.js";
import { sendToAccount } from "../realtime/hub.js";

export interface NotificationRow {
  id: string;
  kind: OsNotificationKind;
  title: string;
  body: string;
  href_json: OsNotificationHref | null;
  meta_json: Record<string, unknown> | null;
  created_at: Date;
  read_at: Date | null;
}

export function toNotificationView(row: NotificationRow): OsNotification {
  return {
    id: row.id,
    kind: row.kind,
    title: row.title,
    body:
      row.kind === "money_move"
        ? row.body.replace(
            /\bAmarket (set prize|Store|buy|sale|bounty cancelled) ·/g,
            "BigBlackMarket $1 ·",
          )
        : row.body,
    createdAt: row.created_at.toISOString(),
    readAt: row.read_at ? row.read_at.toISOString() : null,
    href: row.href_json ?? null,
    meta: row.meta_json ?? null,
  };
}

const MESSAGE_KIND_SQL = OS_MESSAGE_NOTIFICATION_KINDS.map(
  (k) => `'${k}'`,
).join(", ");

const EXCLUDED_KIND_SQL = OS_SHELL_EXCLUDED_NOTIFICATION_KINDS.map(
  (k) => `'${k}'`,
).join(", ");

const SHELL_TRAY_KIND_SQL =
  EXCLUDED_KIND_SQL.length > 0
    ? `${MESSAGE_KIND_SQL}, ${EXCLUDED_KIND_SQL}`
    : MESSAGE_KIND_SQL;

function channelKindSql(channel: OsNotificationChannel): string | null {
  if (channel === "all") return null;
  if (channel === "messages") return `kind IN (${MESSAGE_KIND_SQL})`;
  return `kind NOT IN (${SHELL_TRAY_KIND_SQL})`;
}

export async function unreadCounts(
  accountId: string,
): Promise<{ unreadAlerts: number; unreadMessages: number; unreadCount: number }> {
  const { rows } = await query<{ alerts: string; messages: string }>(
    `SELECT
       count(*) FILTER (WHERE kind NOT IN (${SHELL_TRAY_KIND_SQL}))::text AS alerts,
       count(*) FILTER (WHERE kind IN (${MESSAGE_KIND_SQL}))::text AS messages
     FROM os_notifications
     WHERE account_id = $1 AND read_at IS NULL`,
    [accountId],
  );
  const unreadAlerts = Number(rows[0]?.alerts ?? 0);
  const unreadMessages = Number(rows[0]?.messages ?? 0);
  return {
    unreadAlerts,
    unreadMessages,
    unreadCount: unreadAlerts + unreadMessages,
  };
}

/** @deprecated Prefer unreadCounts; kept for narrow call sites. */
export async function unreadCount(accountId: string): Promise<number> {
  const counts = await unreadCounts(accountId);
  return counts.unreadCount;
}

export async function pushUnreadCounts(accountId: string): Promise<{
  unreadAlerts: number;
  unreadMessages: number;
  unreadCount: number;
}> {
  const counts = await unreadCounts(accountId);
  sendToAccount(accountId, {
    type: "notifications.unread",
    unreadAlerts: counts.unreadAlerts,
    unreadMessages: counts.unreadMessages,
    unreadCount: counts.unreadCount,
  });
  return counts;
}

export async function listNotifications(
  accountId: string,
  limit = 40,
  channel: OsNotificationChannel = "all",
): Promise<{
  notifications: OsNotification[];
  unreadCount: number;
  unreadAlerts: number;
  unreadMessages: number;
}> {
  const capped = Math.min(Math.max(limit, 1), 100);
  const kindFilter = channelKindSql(channel);
  const { rows } = await query<NotificationRow>(
    `SELECT id, kind, title, body, href_json, meta_json, created_at, read_at
     FROM os_notifications
     WHERE account_id = $1
       ${kindFilter ? `AND ${kindFilter}` : ""}
     ORDER BY created_at DESC
     LIMIT $2`,
    [accountId, capped],
  );
  const counts = await unreadCounts(accountId);
  const unreadCount =
    channel === "messages"
      ? counts.unreadMessages
      : channel === "alerts"
        ? counts.unreadAlerts
        : counts.unreadCount;
  return {
    notifications: rows.map(toNotificationView),
    unreadCount,
    unreadAlerts: counts.unreadAlerts,
    unreadMessages: counts.unreadMessages,
  };
}

/** Recent unread rows for reconnect / login catch-up (newest first). */
export async function listUnreadCatchup(
  accountId: string,
  limit = 5,
): Promise<{
  notifications: OsNotification[];
  unreadCount: number;
  unreadAlerts: number;
  unreadMessages: number;
}> {
  const capped = Math.min(Math.max(limit, 1), 20);
  const { rows } = await query<NotificationRow>(
    `SELECT id, kind, title, body, href_json, meta_json, created_at, read_at
     FROM os_notifications
     WHERE account_id = $1 AND read_at IS NULL
     ORDER BY created_at DESC
     LIMIT $2`,
    [accountId, capped],
  );
  const counts = await unreadCounts(accountId);
  return {
    notifications: rows.map(toNotificationView),
    unreadCount: counts.unreadCount,
    unreadAlerts: counts.unreadAlerts,
    unreadMessages: counts.unreadMessages,
  };
}

/**
 * Persist first, then best-effort WS push.
 * Recipients with no open socket still get the row; catch-up on next connect.
 *
 * Set `href.app` to the originating (or destination) OS app id — the web shell
 * skins toast/tray chrome from that id. Omit only for true system events.
 */
export async function createNotification(
  accountId: string,
  input: {
    kind: OsNotificationKind;
    title: string;
    body?: string;
    href?: OsNotificationHref | null;
    meta?: Record<string, unknown> | null;
  },
  db?: PoolClient,
): Promise<OsNotification> {
  // Same connection as the caller when one is open. A second connection
  // would wait forever on the account row lock that transaction already holds.
  const params = [
    accountId,
    input.kind,
    input.title,
    input.body ?? "",
    input.href ? JSON.stringify(input.href) : null,
    input.meta ? JSON.stringify(input.meta) : null,
  ];
  const sql = `INSERT INTO os_notifications (
       account_id, kind, title, body, href_json, meta_json
     ) VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb)
     RETURNING id, kind, title, body, href_json, meta_json, created_at, read_at`;
  const { rows } = db
    ? await db.query<NotificationRow>(sql, params)
    : await query<NotificationRow>(sql, params);
  const notification = toNotificationView(rows[0]!);
  sendToAccount(accountId, { type: "notification", notification });
  if (!db) await pushUnreadCounts(accountId);
  return notification;
}

export async function markNotificationRead(
  accountId: string,
  notificationId: string,
): Promise<OsNotification | null> {
  const { rows } = await query<NotificationRow>(
    `UPDATE os_notifications
     SET read_at = COALESCE(read_at, now())
     WHERE id = $1 AND account_id = $2
     RETURNING id, kind, title, body, href_json, meta_json, created_at, read_at`,
    [notificationId, accountId],
  );
  const row = rows[0];
  if (!row) return null;
  await pushUnreadCounts(accountId);
  return toNotificationView(row);
}

export async function markAllNotificationsRead(
  accountId: string,
  channel: OsNotificationChannel = "all",
): Promise<{
  unreadCount: number;
  unreadAlerts: number;
  unreadMessages: number;
}> {
  const kindFilter = channelKindSql(channel);
  await query(
    `UPDATE os_notifications
     SET read_at = now()
     WHERE account_id = $1 AND read_at IS NULL
       ${kindFilter ? `AND ${kindFilter}` : ""}`,
    [accountId],
  );
  return pushUnreadCounts(accountId);
}

/** Chat DM received — opens UserFaces on that thread when tapped. */
export async function notifyChatMessage(
  recipientId: string,
  opts: {
    conversationId: string;
    senderNick: string;
    body: string;
    messageId: string;
  },
): Promise<OsNotification> {
  const preview =
    opts.body.length > 120 ? `${opts.body.slice(0, 117)}…` : opts.body;
  return createNotification(recipientId, {
    kind: "chat_message",
    title: `Message from @${opts.senderNick}`,
    body: preview,
    href: {
      app: "userfaces",
      conversationId: opts.conversationId,
      peerNick: opts.senderNick,
    },
    meta: { messageId: opts.messageId, senderNick: opts.senderNick },
  });
}

export async function notifyHackComplete(
  accountId: string,
  opts: {
    jobId: string;
    hackType: string;
    targetLabel: string;
    status: string;
    result: Record<string, unknown> | null;
  },
): Promise<OsNotification> {
  const verb =
    opts.hackType === "scam"
      ? "Scam"
      : opts.hackType === "disinfo"
        ? "Disinfo"
        : opts.hackType === "spy"
          ? "Spy"
          : opts.hackType === "hidden_port"
            ? "Hidden Port"
            : opts.hackType === "sabotage"
              ? "Sabotage"
              : opts.hackType === "block_services"
                ? "Block Services"
                : opts.hackType === "electoral_interference"
                  ? "Electoral Interference"
                  : opts.hackType === "counter_hack"
                    ? "Counter-hack"
                    : "Steal data";
  let title = `${verb} finished`;
  let body = `vs ${opts.targetLabel}`;

  if (opts.status === "succeeded") {
    title = `${verb} succeeded`;
    if (opts.hackType === "steal_data" && typeof opts.result?.qty === "number") {
      body = `Stole ${formatMoney(opts.result.qty)} data from ${opts.targetLabel}`;
    } else if (opts.hackType === "spy") {
      body = `Snapshot saved for ${opts.targetLabel}. Spy again to refresh.`;
    } else if (opts.hackType === "hidden_port") {
      body = `Backdoor planted on ${opts.targetLabel} for 24 hours.`;
    } else if (opts.hackType === "sabotage") {
      body = `Cut daily income at ${opts.targetLabel} for 24 hours.`;
    } else if (opts.hackType === "block_services") {
      body = `Services blocked in ${opts.targetLabel} for 24 hours.`;
    } else if (opts.hackType === "electoral_interference") {
      body = `Your Disinfo on ${opts.targetLabel} hits twice as hard for 24 hours.`;
    } else if (opts.hackType === "counter_hack") {
      body =
        opts.result?.alreadyActive === true
          ? `${opts.targetLabel} already has an active Counter-hack shield. No second shield was added.`
          : `Shield on ${opts.targetLabel} for 24 hours. Attackers have a lower success chance and take longer.`;
    } else if (
      opts.hackType === "scam" &&
      typeof opts.result?.amount === "number"
    ) {
      body = `Took ${formatMoney(opts.result.amount)} money from ${opts.targetLabel}`;
    } else if (opts.hackType === "disinfo") {
      const shift =
        typeof opts.result?.shiftPct === "number"
          ? Number(opts.result.shiftPct).toFixed(3)
          : null;
      const dir =
        opts.result?.direction === "down"
          ? "down"
          : opts.result?.direction === "up"
            ? "up"
            : null;
      body =
        shift && dir
          ? `Shifted ${opts.targetLabel} ${dir} by ${shift}%`
          : `Preference push landed on ${opts.targetLabel}`;
    } else {
      body = `Success on ${opts.targetLabel}`;
    }
  } else if (opts.status === "failed") {
    title = `${verb} failed`;
    body =
      opts.result?.newPlayerScamLimit === true
        ? `Stopped on ${opts.targetLabel}: it would go over today's Scam limit for this new player. Your data is back and the police bar did not go up.`
        : `Failed on ${opts.targetLabel}. Police bar went up.`;
  } else if (opts.status === "cancelled_by_police") {
    title = `${verb} cancelled`;
    body = `Police cancelled the job on ${opts.targetLabel}`;
  } else if (opts.status === "cancelled") {
    title = `${verb} cancelled`;
    body = `You cancelled the job on ${opts.targetLabel}. Start costs were refunded.`;
  }

  const fakeNewserInstalled = isFakeNewserHackType(opts.hackType)
    ? await isAppInstalled(accountId, "fakenewser")
    : false;
  return createNotification(accountId, {
    kind: "hack_complete",
    title,
    body,
    href:
      opts.hackType === "spy"
        ? { app: "userfaces" }
        : fakeNewserInstalled
          ? { app: "fakenewser" }
          : { app: "h4ck" },
    meta: {
      jobId: opts.jobId,
      status: opts.status,
      hackType: opts.hackType,
    },
  });
}

/** Always fire for player spy targets (success or fail). NPCs: do not call. */
export async function notifySpyProbe(
  targetAccountId: string,
  opts: {
    observerNick: string;
    succeeded: boolean;
    jobId: string;
  },
): Promise<OsNotification> {
  const title = opts.succeeded ? "You were spied on" : "Spy attempt failed on you";
  const body = opts.succeeded
    ? `@${opts.observerNick} pulled a snapshot of your hidden stats.`
    : `@${opts.observerNick} tried to spy on you and failed.`;
  return createNotification(targetAccountId, {
    kind: "spy_probe",
    title,
    body,
    href: { app: "userfaces" },
    meta: {
      jobId: opts.jobId,
      observerNick: opts.observerNick,
      succeeded: opts.succeeded,
    },
  });
}

/** Founder notice when someone attempts Sabotage on their company. */
export async function notifyCompanySabotage(
  founderAccountId: string,
  opts: {
    companyName: string;
    observerNick: string;
    succeeded: boolean;
    jobId: string;
  },
): Promise<OsNotification> {
  const title = opts.succeeded
    ? "Your company was sabotaged"
    : "Sabotage attempt failed on your company";
  const body = opts.succeeded
    ? `@${opts.observerNick} disrupted production at ${opts.companyName} for 24 hours.`
    : `@${opts.observerNick} tried to sabotage ${opts.companyName} and failed.`;
  return createNotification(founderAccountId, {
    kind: "company_sabotage",
    title,
    body,
    href: { app: "entrepeniour" },
    meta: {
      jobId: opts.jobId,
      observerNick: opts.observerNick,
      companyName: opts.companyName,
      succeeded: opts.succeeded,
    },
  });
}

/** Confirm Counter-hack activation to the shielded player / company founder. */
export async function notifyCounterHackActive(
  accountId: string,
  opts: {
    planterNick: string;
    subjectLabel: string;
    expiresAt: string | null;
    jobId: string;
  },
): Promise<OsNotification> {
  const until = opts.expiresAt
    ? new Date(opts.expiresAt).toISOString().slice(0, 16).replace("T", " ")
    : "the next day";
  return createNotification(accountId, {
    kind: "counter_hack_active",
    title: "Counter-hack active",
    body: `@${opts.planterNick} protected ${opts.subjectLabel} until ${until}.`,
    href: { app: "h4ck" },
    meta: {
      jobId: opts.jobId,
      planterNick: opts.planterNick,
      subjectLabel: opts.subjectLabel,
      expiresAt: opts.expiresAt,
    },
  });
}

/** Founders with a seat in the nation learn about a Block Services attempt. */
export async function notifyNationServicesBlocked(
  founderAccountId: string,
  opts: {
    nationLabel: string;
    companyName: string;
    observerNick: string;
    succeeded: boolean;
    jobId: string;
  },
): Promise<OsNotification> {
  const title = opts.succeeded
    ? "National services blocked"
    : "Block Services attempt failed";
  const body = opts.succeeded
    ? `@${opts.observerNick} blocked services in ${opts.nationLabel}. Seat income for ${opts.companyName} is reduced for 24 hours.`
    : `@${opts.observerNick} tried to block services in ${opts.nationLabel} and failed.`;
  return createNotification(founderAccountId, {
    kind: "nation_services_blocked",
    title,
    body,
    href: { app: "entrepeniour" },
    meta: {
      jobId: opts.jobId,
      observerNick: opts.observerNick,
      nationLabel: opts.nationLabel,
      companyName: opts.companyName,
      succeeded: opts.succeeded,
    },
  });
}

/** Midnight notice when sabotage reduced that day's company income. */
export async function notifyCompanyIncomeReduced(
  founderAccountId: string,
  opts: {
    companyName: string;
    incomeBefore: number;
    incomeAfter: number;
    incomeMult: number;
    activeCount: number;
    gameDay: string;
  },
): Promise<OsNotification> {
  const pct = Math.round((1 - opts.incomeMult) * 1000) / 10;
  return createNotification(founderAccountId, {
    kind: "company_income_reduced",
    title: "Daily income cut by sabotage",
    body: `${opts.companyName}: income ${formatMoney(opts.incomeBefore)} to ${formatMoney(opts.incomeAfter)} (−${pct}% from ${opts.activeCount} active sabotage${opts.activeCount === 1 ? "" : "s"}).`,
    href: { app: "entrepeniour" },
    meta: {
      companyName: opts.companyName,
      incomeBefore: opts.incomeBefore,
      incomeAfter: opts.incomeAfter,
      incomeMult: opts.incomeMult,
      activeCount: opts.activeCount,
      gameDay: opts.gameDay,
    },
  });
}

/** Boss + employees: company cash just went below zero. */
export async function notifyCompanyCashNegative(
  accountId: string,
  opts: {
    companyName: string;
    cash: number;
    daysUntilClose: number;
    role: "boss" | "employee";
    gameDay: string;
  },
): Promise<OsNotification> {
  const title = "Company cash is negative";
  const body =
    opts.role === "boss"
      ? `${opts.companyName} is in the red (${formatMoney(opts.cash)}). If it stays negative for ${opts.daysUntilClose} more game days, the company closes.`
      : `${opts.companyName} is in the red. If it stays negative for ${opts.daysUntilClose} more game days, the company closes.`;
  return createNotification(accountId, {
    kind: "company_cash_negative",
    title,
    body,
    href: { app: opts.role === "boss" ? "entrepeniour" : "workworkwork" },
    meta: {
      companyName: opts.companyName,
      cash: opts.cash,
      daysUntilClose: opts.daysUntilClose,
      role: opts.role,
      gameDay: opts.gameDay,
    },
  });
}

/** Boss + employees: little time left before auto-close. */
export async function notifyCompanyCashNegativeWarning(
  accountId: string,
  opts: {
    companyName: string;
    daysUntilClose: number;
    role: "boss" | "employee";
    gameDay: string;
  },
): Promise<OsNotification> {
  return createNotification(accountId, {
    kind: "company_cash_negative_warning",
    title: "Company close is near",
    body: `${opts.companyName} has stayed in the red. About ${opts.daysUntilClose} game day${opts.daysUntilClose === 1 ? "" : "s"} left before automatic close.`,
    href: { app: opts.role === "boss" ? "entrepeniour" : "workworkwork" },
    meta: {
      companyName: opts.companyName,
      daysUntilClose: opts.daysUntilClose,
      role: opts.role,
      gameDay: opts.gameDay,
    },
  });
}

/** Boss + employees: company closed after continuous red cash. */
export async function notifyCompanyAutoClosed(
  accountId: string,
  opts: {
    companyName: string;
    debt: number;
    debtPaid: number;
    upgradesReduced: boolean;
    role: "boss" | "employee";
    gameDay: string;
  },
): Promise<OsNotification> {
  let body: string;
  if (opts.role === "employee") {
    body = `${opts.companyName} closed after staying in the red too long. You no longer work there.`;
  } else if (opts.debtPaid > 0) {
    body = `${opts.companyName} closed after staying in the red too long. ${formatMoney(opts.debtPaid)} was taken from your money to cover the debt.`;
  } else if (opts.upgradesReduced) {
    body = `${opts.companyName} closed after staying in the red too long. Your money could not cover the full debt, so company upgrades were reduced instead.`;
  } else {
    body = `${opts.companyName} closed after staying in the red too long.`;
  }
  return createNotification(accountId, {
    kind: "company_auto_closed",
    title: "Company closed",
    body,
    href: { app: opts.role === "boss" ? "entrepeniour" : "workworkwork" },
    meta: {
      companyName: opts.companyName,
      debt: opts.debt,
      debtPaid: opts.debtPaid,
      upgradesReduced: opts.upgradesReduced,
      role: opts.role,
      gameDay: opts.gameDay,
    },
  });
}

/** Fail-only: player target learns a Hidden Port plant attempt failed. */
export async function notifyHiddenPortProbe(
  targetAccountId: string,
  opts: {
    observerNick: string;
    jobId: string;
  },
): Promise<OsNotification> {
  return createNotification(targetAccountId, {
    kind: "hidden_port_probe",
    title: "Hidden Port attempt failed on you",
    body: `@${opts.observerNick} tried to plant a Hidden Port on you and failed.`,
    href: { app: "h4ck" },
    meta: {
      jobId: opts.jobId,
      observerNick: opts.observerNick,
      succeeded: false,
    },
  });
}

export async function notifyPoliceLock(
  accountId: string,
  opts: {
    lockUntil: string;
    minutes: number;
    confiscatedQty?: number;
  },
): Promise<OsNotification> {
  const qty = opts.confiscatedQty ?? 0;
  const seize =
    qty > 0
      ? ` Seized ${formatMoney(qty)} unprotected data.`
      : " No unprotected data to seize.";
  return createNotification(accountId, {
    kind: "police_lock",
    title: "Police lock",
    body: `Tools offline for ~${opts.minutes} min.${seize} Chat still works.`,
    href: { app: "userfaces" },
    meta: {
      lockUntil: opts.lockUntil,
      minutes: opts.minutes,
      confiscatedQty: qty,
    },
  });
}

export function notificationBelongsToChannel(
  kind: string,
  channel: OsNotificationChannel,
): boolean {
  if (channel === "all") return true;
  if (isShellExcludedNotificationKind(kind)) return false;
  const isMessage = isMessageNotificationKind(kind);
  return channel === "messages" ? isMessage : !isMessage;
}

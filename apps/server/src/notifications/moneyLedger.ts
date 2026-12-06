/**
 * Emit OS money alerts from MoneyBank ledger rows (single source).
 * Inserts inside the caller's transaction; WS push is deferred until the
 * notification row is visible (post-commit).
 */
import type { PoolClient } from "pg";
import {
  MONEY_NOTIFY_GROUP_WINDOW_MS,
  moneyNotificationCopy,
  type OsNotification,
} from "@h4ck/shared";
import { query } from "../db/pool.js";
import { sendToAccount } from "../realtime/hub.js";
import { pushUnreadCounts, toNotificationView } from "./service.js";

interface NotificationRow {
  id: string;
  kind: OsNotification["kind"];
  title: string;
  body: string;
  href_json: OsNotification["href"];
  meta_json: Record<string, unknown> | null;
  created_at: Date;
  read_at: Date | null;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((x): x is string => typeof x === "string");
}

function schedulePush(accountId: string, notificationId: string): void {
  const tryPush = (triesLeft: number) => {
    void (async () => {
      const { rows } = await query<NotificationRow>(
        `SELECT id, kind, title, body, href_json, meta_json, created_at, read_at
         FROM os_notifications
         WHERE id = $1 AND account_id = $2`,
        [notificationId, accountId],
      );
      const row = rows[0];
      if (!row) {
        if (triesLeft > 0) {
          setTimeout(() => tryPush(triesLeft - 1), 40);
        }
        return;
      }
      const notification = toNotificationView(row);
      sendToAccount(accountId, { type: "notification", notification });
      await pushUnreadCounts(accountId);
    })().catch(() => {
      /* best-effort */
    });
  };
  setImmediate(() => tryPush(25));
}

/**
 * Create or fold a money alert for one ledger row (same txn as the ledger).
 * Fold rule: unread alert of the same OS kind + ledger kind within
 * MONEY_NOTIFY_GROUP_WINDOW_MS → update amount/count instead of a new row.
 */
export async function notifyMoneyLedgerEntry(
  client: PoolClient,
  opts: {
    accountId: string;
    ledgerId: string;
    amount: number;
    kind: string;
    memo: string;
  },
): Promise<OsNotification> {
  const windowSeconds = MONEY_NOTIFY_GROUP_WINDOW_MS / 1000;
  const { rows: recent } = await client.query<NotificationRow>(
    `SELECT id, kind, title, body, href_json, meta_json, created_at, read_at
     FROM os_notifications
     WHERE account_id = $1
       AND kind IN ('salary', 'money_move')
       AND read_at IS NULL
       AND created_at >= now() - ($2::text || ' seconds')::interval
       AND COALESCE(meta_json->>'ledgerKind', '') = $3
     ORDER BY created_at DESC
     LIMIT 1
     FOR UPDATE`,
    [opts.accountId, String(windowSeconds), opts.kind],
  );

  const existing = recent[0];
  if (existing) {
    const meta = existing.meta_json ?? {};
    const prevAmount =
      typeof meta.amount === "number" ? meta.amount : Number(meta.amount) || 0;
    const prevCount =
      typeof meta.groupedCount === "number"
        ? meta.groupedCount
        : Number(meta.groupedCount) || 1;
    const ledgerIds = asStringArray(meta.ledgerIds);
    if (!ledgerIds.includes(opts.ledgerId)) ledgerIds.push(opts.ledgerId);

    const nextAmount = prevAmount + opts.amount;
    const nextCount = prevCount + 1;
    const copy = moneyNotificationCopy({
      amount: nextAmount,
      kind: opts.kind,
      memo: opts.memo,
      groupedCount: nextCount,
    });
    const nextMeta = {
      ...meta,
      amount: nextAmount,
      ledgerKind: opts.kind,
      ledgerIds,
      groupedCount: nextCount,
      lastMemo: opts.memo,
    };

    const { rows } = await client.query<NotificationRow>(
      `UPDATE os_notifications
       SET title = $3,
           body = $4,
           meta_json = $5::jsonb,
           created_at = now()
       WHERE id = $1 AND account_id = $2
       RETURNING id, kind, title, body, href_json, meta_json, created_at, read_at`,
      [
        existing.id,
        opts.accountId,
        copy.title,
        copy.body,
        JSON.stringify(nextMeta),
      ],
    );
    const notification = toNotificationView(rows[0]!);
    schedulePush(opts.accountId, notification.id);
    return notification;
  }

  const copy = moneyNotificationCopy({
    amount: opts.amount,
    kind: opts.kind,
    memo: opts.memo,
  });
  const meta = {
    amount: opts.amount,
    ledgerKind: opts.kind,
    ledgerId: opts.ledgerId,
    ledgerIds: [opts.ledgerId],
    groupedCount: 1,
    lastMemo: opts.memo,
  };

  const { rows } = await client.query<NotificationRow>(
    `INSERT INTO os_notifications (
       account_id, kind, title, body, href_json, meta_json
     ) VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb)
     RETURNING id, kind, title, body, href_json, meta_json, created_at, read_at`,
    [
      opts.accountId,
      copy.osKind,
      copy.title,
      copy.body,
      JSON.stringify({ app: "moneybank" }),
      JSON.stringify(meta),
    ],
  );
  const notification = toNotificationView(rows[0]!);
  schedulePush(opts.accountId, notification.id);
  return notification;
}

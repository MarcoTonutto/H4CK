/**
 * Admin moderation queue: list player reports and resolve them.
 */
import {
  isAdminMuteHours,
  isAdminReportStatus,
  sanitizePlayerText,
  type AdminAuditAction,
  type AdminReportListItem,
  type AdminReportStatus,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { createNotification } from "../notifications/service.js";
import { adminBlockAccount, assertAdminAccount } from "./admin.js";

function httpError(message: string, statusCode: number): Error {
  return Object.assign(new Error(message), { statusCode });
}

const DEFAULT_WARN_BODY =
  "A moderator reviewed a report about your account. Follow the community rules.";

interface ReportRow {
  id: string;
  status: AdminReportStatus;
  source: AdminReportListItem["source"];
  reason: string;
  note: string;
  snapshot_body: string;
  snapshot_nick: string;
  reporter_id: string;
  reporter_nick: string | null;
  reporter_email: string;
  reported_id: string;
  reported_nick: string | null;
  reported_email: string;
  message_id: string | null;
  source_message_id: string | null;
  created_at: Date;
  resolved_at: Date | null;
  resolved_by: string | null;
  resolution_note: string;
}

function toReport(row: ReportRow): AdminReportListItem {
  return {
    id: row.id,
    status: row.status,
    source: row.source,
    reason: row.reason,
    note: row.note,
    snapshotBody: row.snapshot_body,
    snapshotNick: row.snapshot_nick,
    reporterId: row.reporter_id,
    reporterNick: row.reporter_nick,
    reporterEmail: row.reporter_email,
    reportedId: row.reported_id,
    reportedNick: row.reported_nick,
    reportedEmail: row.reported_email,
    messageId: row.message_id,
    sourceMessageId: row.source_message_id,
    createdAt: row.created_at.toISOString(),
    resolvedAt: row.resolved_at ? row.resolved_at.toISOString() : null,
    resolvedBy: row.resolved_by,
    resolutionNote: row.resolution_note,
  };
}

const REPORT_SELECT = `
  SELECT r.id, r.status, r.source, r.reason, r.note,
         r.snapshot_body, r.snapshot_nick,
         r.reporter_id, rp.nick AS reporter_nick, ra.email AS reporter_email,
         r.reported_id, dp.nick AS reported_nick, da.email AS reported_email,
         r.message_id, r.source_message_id,
         r.created_at, r.resolved_at, r.resolved_by, r.resolution_note
  FROM userfaces_reports r
  JOIN accounts ra ON ra.id = r.reporter_id
  JOIN accounts da ON da.id = r.reported_id
  LEFT JOIN userfaces_profiles rp ON rp.account_id = r.reporter_id
  LEFT JOIN userfaces_profiles dp ON dp.account_id = r.reported_id
`;

async function writeAudit(
  client: PoolClient,
  opts: {
    actorAccountId: string;
    action: AdminAuditAction;
    targetAccountId: string | null;
    targetNick: string | null;
    detail?: Record<string, unknown>;
  },
): Promise<void> {
  await client.query(
    `INSERT INTO admin_audit_log (
       actor_account_id, actor_label, action,
       target_account_id, target_nick, detail
     ) VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [
      opts.actorAccountId,
      "admin",
      opts.action,
      opts.targetAccountId,
      opts.targetNick,
      JSON.stringify(opts.detail ?? {}),
    ],
  );
}

export async function listAdminReports(
  actorAccountId: string,
  status: AdminReportStatus | "all" = "pending",
  limit = 80,
): Promise<{
  reports: AdminReportListItem[];
  total: number;
  status: AdminReportStatus | "all";
}> {
  await assertAdminAccount(actorAccountId);
  const filter: AdminReportStatus | "all" =
    status === "all" || isAdminReportStatus(status) ? status : "pending";
  const capped = Math.min(Math.max(1, limit), 100);

  const params: unknown[] = [];
  let where = "";
  if (filter !== "all") {
    params.push(filter);
    where = `WHERE r.status = $1`;
  }

  const { rows: countRows } = await pool.query<{ n: string }>(
    `SELECT COUNT(*)::text AS n FROM userfaces_reports r ${where}`,
    params,
  );
  params.push(capped);
  const limitIdx = params.length;
  const { rows } = await pool.query<ReportRow>(
    `${REPORT_SELECT}
     ${where}
     ORDER BY r.created_at DESC
     LIMIT $${limitIdx}`,
    params,
  );
  return {
    reports: rows.map(toReport),
    total: Number(countRows[0]?.n ?? 0),
    status: filter,
  };
}

async function loadPendingReport(
  client: PoolClient,
  reportId: string,
): Promise<ReportRow> {
  const { rows } = await client.query<ReportRow>(
    `${REPORT_SELECT} WHERE r.id = $1 FOR UPDATE OF r`,
    [reportId],
  );
  const row = rows[0];
  if (!row) {
    throw httpError("Report not found", 404);
  }
  if (row.status !== "pending") {
    throw httpError("This report is already resolved", 409);
  }
  return row;
}

async function markResolved(
  client: PoolClient,
  opts: {
    reportId: string;
    actorAccountId: string;
    status: Exclude<AdminReportStatus, "pending">;
    note: string;
  },
): Promise<void> {
  await client.query(
    `UPDATE userfaces_reports
     SET status = $2,
         resolved_at = now(),
         resolved_by = $3,
         resolution_note = $4
     WHERE id = $1`,
    [opts.reportId, opts.status, opts.actorAccountId, opts.note],
  );
}

export async function adminIgnoreReport(
  actorAccountId: string,
  reportId: string,
): Promise<{ ok: true }> {
  await assertAdminAccount(actorAccountId);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const row = await loadPendingReport(client, reportId);
    await markResolved(client, {
      reportId,
      actorAccountId,
      status: "ignored",
      note: "",
    });
    await writeAudit(client, {
      actorAccountId,
      action: "report_ignore",
      targetAccountId: row.reported_id,
      targetNick: row.reported_nick,
      detail: { reportId, reporterId: row.reporter_id },
    });
    await client.query("COMMIT");
    return { ok: true };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function adminWarnFromReport(
  actorAccountId: string,
  reportId: string,
  noteRaw = "",
): Promise<{ ok: true }> {
  await assertAdminAccount(actorAccountId);
  const note = sanitizePlayerText(noteRaw, 500);
  const client = await pool.connect();
  let reportedId = "";
  try {
    await client.query("BEGIN");
    const row = await loadPendingReport(client, reportId);
    reportedId = row.reported_id;
    await client.query(
      `INSERT INTO account_moderation (account_id, warn_count, last_warned_at, updated_at)
       VALUES ($1, 1, now(), now())
       ON CONFLICT (account_id) DO UPDATE
         SET warn_count = account_moderation.warn_count + 1,
             last_warned_at = now(),
             updated_at = now()`,
      [row.reported_id],
    );
    await markResolved(client, {
      reportId,
      actorAccountId,
      status: "warned",
      note,
    });
    await writeAudit(client, {
      actorAccountId,
      action: "report_warn",
      targetAccountId: row.reported_id,
      targetNick: row.reported_nick,
      detail: { reportId, note },
    });
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  await createNotification(reportedId, {
    kind: "admin_warning",
    title: "Account warning",
    body: note || DEFAULT_WARN_BODY,
  });
  return { ok: true };
}

export async function adminMuteFromReport(
  actorAccountId: string,
  reportId: string,
  hours: number,
  noteRaw = "",
): Promise<{ ok: true; mutedUntil: string }> {
  await assertAdminAccount(actorAccountId);
  if (!isAdminMuteHours(hours)) {
    throw httpError("Mute duration must be a whole number of hours from 1 to 720", 400);
  }
  const note = sanitizePlayerText(noteRaw, 500);
  const mutedUntil = new Date(Date.now() + hours * 60 * 60 * 1000);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const row = await loadPendingReport(client, reportId);
    if (row.reported_id === actorAccountId) {
      throw httpError("You cannot mute your own account", 400);
    }
    await client.query(
      `INSERT INTO account_moderation (account_id, muted_until, mute_reason, updated_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (account_id) DO UPDATE
         SET muted_until = EXCLUDED.muted_until,
             mute_reason = EXCLUDED.mute_reason,
             updated_at = now()`,
      [row.reported_id, mutedUntil, note],
    );
    await markResolved(client, {
      reportId,
      actorAccountId,
      status: "muted",
      note,
    });
    await writeAudit(client, {
      actorAccountId,
      action: "report_mute",
      targetAccountId: row.reported_id,
      targetNick: row.reported_nick,
      detail: {
        reportId,
        hours,
        mutedUntil: mutedUntil.toISOString(),
        note,
      },
    });
    await client.query("COMMIT");
    return { ok: true, mutedUntil: mutedUntil.toISOString() };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function adminBlockFromReport(
  actorAccountId: string,
  reportId: string,
): Promise<{ ok: true; sessionsClosed: number }> {
  await assertAdminAccount(actorAccountId);
  const loaded = await pool.query<{
    id: string;
    status: string;
    reported_id: string;
    reported_nick: string | null;
  }>(
    `SELECT r.id, r.status, r.reported_id, p.nick AS reported_nick
     FROM userfaces_reports r
     LEFT JOIN userfaces_profiles p ON p.account_id = r.reported_id
     WHERE r.id = $1`,
    [reportId],
  );
  const peek = loaded.rows[0];
  if (!peek) {
    throw httpError("Report not found", 404);
  }
  if (peek.status !== "pending") {
    throw httpError("This report is already resolved", 409);
  }

  const blocked = await adminBlockAccount(actorAccountId, peek.reported_id);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const row = await loadPendingReport(client, reportId);
    await markResolved(client, {
      reportId,
      actorAccountId,
      status: "blocked",
      note: "",
    });
    await writeAudit(client, {
      actorAccountId,
      action: "report_block",
      targetAccountId: row.reported_id,
      targetNick: row.reported_nick,
      detail: { reportId, sessionsClosed: blocked.sessionsClosed },
    });
    await client.query("COMMIT");
    return { ok: true, sessionsClosed: blocked.sessionsClosed };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

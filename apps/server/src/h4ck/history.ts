/**
 * Paginated settled-job history for the H4CK History tab.
 * Reads hack_jobs for the authenticated attacker only (manual + AI Agents).
 */
import {
  H4CK_HISTORY_PAGE_DEFAULT,
  H4CK_HISTORY_PAGE_MAX,
  type H4ckHistoryEntry,
  type H4ckHistoryOrigin,
  type H4ckHistoryResponse,
  type HackJobStatus,
  type HackType,
} from "@h4ck/shared";
import { query } from "../db/pool.js";
import { requireH4ckInstalled } from "./guards.js";
import type { HackJobRow } from "./types.js";
import { jobToView } from "./types.js";

const SETTLED: HackJobStatus[] = [
  "succeeded",
  "failed",
  "cancelled_by_police",
  "cancelled",
];

function toHistoryEntry(row: HackJobRow): H4ckHistoryEntry {
  const view = jobToView(row);
  const startedMs = new Date(view.startedAt).getTime();
  const endsMs = new Date(view.endsAt).getTime();
  const completedMs = view.completedAt
    ? new Date(view.completedAt).getTime()
    : null;
  const plannedDurationMs = Math.max(0, endsMs - startedMs);
  const actualDurationMs =
    completedMs != null && Number.isFinite(completedMs)
      ? Math.max(0, completedMs - startedMs)
      : null;
  return {
    ...view,
    moneyCost: row.money_cost ?? view.moneyCost ?? 0,
    plannedDurationMs,
    actualDurationMs,
    fromAiAgent: Boolean(view.agentId),
  };
}

export async function listH4ckHistory(
  accountId: string,
  opts: {
    limit?: number;
    offset?: number;
    hackType?: HackType;
    status?: Exclude<HackJobStatus, "running">;
    /** Manual vs AI Agents (omit = both). Ignored when agentId is set. */
    origin?: H4ckHistoryOrigin;
    /** Filter to one AI Agents slot (implies AI origin). */
    agentId?: string;
  } = {},
): Promise<H4ckHistoryResponse> {
  await requireH4ckInstalled(accountId);

  const limit = Math.min(
    H4CK_HISTORY_PAGE_MAX,
    Math.max(
      1,
      Math.floor(opts.limit ?? H4CK_HISTORY_PAGE_DEFAULT) ||
        H4CK_HISTORY_PAGE_DEFAULT,
    ),
  );
  const offset = Math.max(0, Math.floor(opts.offset ?? 0) || 0);

  const params: unknown[] = [accountId];
  const filters: string[] = [
    "attacker_id = $1",
    "status = ANY($2::text[])",
    "completed_at IS NOT NULL",
    "helper_id IS NULL",
  ];
  params.push(SETTLED);

  if (opts.hackType) {
    params.push(opts.hackType);
    filters.push(`hack_type = $${params.length}`);
  }
  if (opts.status) {
    params.push(opts.status);
    filters.push(`status = $${params.length}`);
  }
  if (opts.agentId) {
    params.push(opts.agentId);
    filters.push(`agent_id = $${params.length}`);
  } else if (opts.origin === "manual") {
    filters.push("agent_id IS NULL AND helper_id IS NULL");
  } else if (opts.origin === "ai_agents") {
    filters.push("agent_id IS NOT NULL");
  }

  const where = filters.join(" AND ");

  const countParams = params.slice();
  const { rows: countRows } = await query<{ total: string }>(
    `SELECT COUNT(*)::text AS total FROM hack_jobs WHERE ${where}`,
    countParams,
  );
  const total = Math.max(0, Math.floor(Number(countRows[0]?.total ?? 0)));

  params.push(limit);
  const limitIdx = params.length;
  params.push(offset);
  const offsetIdx = params.length;

  const { rows } = await query<HackJobRow>(
    `SELECT *
     FROM hack_jobs
     WHERE ${where}
     ORDER BY completed_at DESC, started_at DESC, id DESC
     LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    params,
  );

  return {
    total,
    limit,
    offset,
    entries: rows.map(toHistoryEntry),
  };
}

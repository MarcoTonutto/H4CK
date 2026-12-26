/**
 * Admin read-only player list/detail enrichment.
 * One aggregated query per page (no N+1). Gambero system account excluded.
 */
import {
  GAMBERO_ACCOUNT_ID,
  isAdminPlayerSortKey,
  type AdminPlayerCompanySummary,
  type AdminPlayerDetail,
  type AdminPlayerListItem,
  type AdminPlayerServerLevels,
  type AdminPlayerSortKey,
  type AdminPlayerSortOrder,
  type AdminPlayerStockSummary,
  type AdminRecentAction,
  type AdminSyndicateSummary,
  STORE_CATALOG_IDS,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { listInstalledAppIds } from "./store.js";
import {
  listHoldingsDetailForAdmin,
  listListedCompaniesForAdmin,
} from "./adminStock.js";

export interface AdminPlayerListOpts {
  query: string;
  limit?: number;
  offset?: number;
  sort?: string;
  order?: string;
}

function httpError(message: string, statusCode: number): Error {
  return Object.assign(new Error(message), { statusCode });
}

function mapServerLevels(row: {
  has_server: boolean | null;
  memory_level: number | null;
  power_level: number | null;
  speed_level: number | null;
  security_level: number | null;
  loot_level: number | null;
  parallel_threads_level: number | null;
  dead_drop_quiet_keys_level: number | null;
  dead_drop_bot_blanket_level: number | null;
  dead_drop_quick_cool_level: number | null;
  dead_drop_soft_restart_level: number | null;
  bitch_cd_level: number | null;
}): AdminPlayerServerLevels {
  return {
    hasServer: Boolean(row.has_server),
    memoryLevel: Number(row.memory_level ?? 0),
    powerLevel: Number(row.power_level ?? 0),
    speedLevel: Number(row.speed_level ?? 0),
    securityLevel: Number(row.security_level ?? 0),
    lootLevel: Number(row.loot_level ?? 0),
    parallelThreadsLevel: Number(row.parallel_threads_level ?? 0),
    deadDropQuietKeysLevel: Number(row.dead_drop_quiet_keys_level ?? 0),
    deadDropBotBlanketLevel: Number(row.dead_drop_bot_blanket_level ?? 0),
    deadDropQuickCoolLevel: Number(row.dead_drop_quick_cool_level ?? 0),
    deadDropSoftRestartLevel: Number(row.dead_drop_soft_restart_level ?? 0),
    bitchContinuousDeleteLevel: Number(row.bitch_cd_level ?? 0),
  };
}

function mapStock(row: {
  stock_shares: string | null;
  stock_positions: string | null;
  stock_market_value: string | null;
  stock_cost_basis: string | null;
}): AdminPlayerStockSummary {
  const marketValue = Number(row.stock_market_value ?? 0);
  const costBasis = Number(row.stock_cost_basis ?? 0);
  return {
    shareCount: Number(row.stock_shares ?? 0),
    positionCount: Number(row.stock_positions ?? 0),
    marketValue,
    costBasis,
    pnl: marketValue - costBasis,
  };
}

function mapCompany(row: {
  company_id: string | null;
  company_name: string | null;
  is_founder: boolean | null;
}): AdminPlayerCompanySummary | null {
  if (!row.company_id || !row.company_name) return null;
  return {
    companyId: row.company_id,
    name: row.company_name,
    role: row.is_founder ? "founder" : "employee",
  };
}

const SERVER_LEVEL_SELECT = `
  COALESCE(ps.has_server, FALSE) AS has_server,
  COALESCE(ps.memory_level, 0) AS memory_level,
  COALESCE(ps.power_level, 0) AS power_level,
  COALESCE(ps.speed_level, 0) AS speed_level,
  COALESCE(ps.security_level, 0) AS security_level,
  COALESCE(ps.loot_level, 0) AS loot_level,
  COALESCE(ps.parallel_threads_level, 0) AS parallel_threads_level,
  COALESCE(ps.dead_drop_quiet_keys_level, 0) AS dead_drop_quiet_keys_level,
  COALESCE(ps.dead_drop_bot_blanket_level, 0) AS dead_drop_bot_blanket_level,
  COALESCE(ps.dead_drop_quick_cool_level, 0) AS dead_drop_quick_cool_level,
  COALESCE(ps.dead_drop_soft_restart_level, 0) AS dead_drop_soft_restart_level,
  COALESCE(bs.continuous_delete_upgrade_level, 0) AS bitch_cd_level`;

const STOCK_LATERAL = `
  LEFT JOIN LATERAL (
    SELECT
      COALESCE(SUM(sh.shares), 0)::text AS stock_shares,
      COUNT(*) FILTER (WHERE sh.shares > 0)::text AS stock_positions,
      COALESCE(SUM(sh.shares * sl.price), 0)::text AS stock_market_value,
      COALESCE(SUM(sh.shares * sh.avg_cost), 0)::text AS stock_cost_basis
    FROM stock_holdings sh
    JOIN stock_listings sl ON sl.id = sh.listing_id AND sl.status = 'listed'
    WHERE sh.account_id = a.id AND sh.shares > 0
  ) stock ON TRUE`;

const COMPANY_JOINS = `
  LEFT JOIN company_employees ce ON ce.account_id = a.id
  LEFT JOIN player_companies pc ON pc.id = ce.company_id`;

const SYNDICATE_LATERAL = `
  LEFT JOIN LATERAL (
    SELECT s.name AS syndicate_name, m.role AS syndicate_role,
           m.syndicate_id AS syndicate_id,
           s.vault_money::text AS vault_money,
           (SELECT COUNT(*)::text FROM syndicate_members sm
             WHERE sm.syndicate_id = s.id) AS member_count,
           (SELECT COUNT(*)::text FROM syndicate_chat_messages cm
             WHERE cm.syndicate_id = s.id) AS chat_count
    FROM syndicate_members m
    JOIN syndicates s ON s.id = m.syndicate_id AND s.status = 'active'
    WHERE m.account_id = a.id
    LIMIT 1
  ) syn ON TRUE`;

const AGG_LATERAL = `
  LEFT JOIN LATERAL (
    SELECT MAX(s.created_at) AS last_access_at
    FROM sessions s
    WHERE s.account_id = a.id
  ) sess ON TRUE
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::text AS report_count
    FROM userfaces_reports r
    WHERE r.reported_id = a.id
  ) reps ON TRUE
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::text AS ai_agent_count
    FROM ai_agents ag
    WHERE ag.account_id = a.id
  ) agents ON TRUE
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::text AS installed_app_count
    FROM installed_apps ia
    WHERE ia.account_id = a.id
  ) apps ON TRUE
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::text AS figa_suspect_count
    FROM figa_audit_log fal
    WHERE fal.account_id = a.id
  ) figa_s ON TRUE
  LEFT JOIN figa_player fp ON fp.account_id = a.id
  LEFT JOIN account_moderation am ON am.account_id = a.id
  LEFT JOIN bitch_settings bs ON bs.account_id = a.id`;

function sortSql(
  sort: AdminPlayerSortKey,
  order: AdminPlayerSortOrder,
): string {
  const dir = order === "asc" ? "ASC" : "DESC";
  const nulls =
    sort === "lastAccessAt" || sort === "nick"
      ? order === "asc"
        ? "NULLS FIRST"
        : "NULLS LAST"
      : "";
  switch (sort) {
    case "money":
      return `COALESCE(ps.money, 0) ${dir}, a.created_at DESC`;
    case "netWorth":
      return `(COALESCE(ps.money, 0) + COALESCE(stock.stock_market_value, '0')::bigint) ${dir}, a.created_at DESC`;
    case "nick":
      return `p.nick_lower ${dir} ${nulls}, a.created_at DESC`;
    case "lastAccessAt":
      return `sess.last_access_at ${dir} ${nulls}, a.created_at DESC`;
    case "reportCount":
      return `COALESCE(reps.report_count::int, 0) ${dir}, a.created_at DESC`;
    case "playerLevel":
      return `COALESCE(ps.memory_used, 0) ${dir}, a.created_at DESC`;
    case "createdAt":
    default:
      return `a.created_at ${dir}`;
  }
}

type ListRow = {
  id: string;
  email: string | null;
  is_admin: boolean;
  blocked_at: Date | null;
  anonymized_at: Date | null;
  is_bot: boolean;
  bot_enabled: boolean | null;
  created_at: Date;
  nick: string | null;
  money: string | null;
  memory_used: number | null;
  has_server: boolean | null;
  memory_level: number | null;
  power_level: number | null;
  speed_level: number | null;
  security_level: number | null;
  loot_level: number | null;
  parallel_threads_level: number | null;
  dead_drop_quiet_keys_level: number | null;
  dead_drop_bot_blanket_level: number | null;
  dead_drop_quick_cool_level: number | null;
  dead_drop_soft_restart_level: number | null;
  bitch_cd_level: number | null;
  stock_shares: string | null;
  stock_positions: string | null;
  stock_market_value: string | null;
  stock_cost_basis: string | null;
  company_id: string | null;
  company_name: string | null;
  is_founder: boolean | null;
  syndicate_name: string | null;
  syndicate_role: "leader" | "vice" | "member" | null;
  ai_agent_count: string | null;
  installed_app_count: string | null;
  last_access_at: Date | null;
  muted_until: Date | null;
  report_count: string | null;
  figa_best_score: string | null;
  figa_suspect_count: string | null;
};

function rowToListItem(row: ListRow): AdminPlayerListItem {
  const money = Number(row.money ?? 0);
  const stock = mapStock(row);
  const mutedUntil = row.muted_until;
  const muted = mutedUntil != null && mutedUntil.getTime() > Date.now();
  const suspectCount = Number(row.figa_suspect_count ?? 0);
  return {
    accountId: row.id,
    nick: row.nick,
    email: row.email,
    money,
    netWorth: money + stock.marketValue,
    playerLevel: Number(row.memory_used ?? 0),
    serverLevels: mapServerLevels(row),
    stock,
    installedAppCount: Number(row.installed_app_count ?? 0),
    company: mapCompany(row),
    syndicate:
      row.syndicate_name && row.syndicate_role
        ? { name: row.syndicate_name, role: row.syndicate_role }
        : null,
    aiAgentCount: Number(row.ai_agent_count ?? 0),
    lastAccessAt: row.last_access_at
      ? row.last_access_at.toISOString()
      : null,
    createdAt: row.created_at.toISOString(),
    isAdmin: row.is_admin,
    blocked: row.blocked_at != null,
    muted,
    mutedUntil: muted ? mutedUntil!.toISOString() : null,
    anonymizedAt: row.anonymized_at
      ? row.anonymized_at.toISOString()
      : null,
    isBot: Boolean(row.is_bot),
    botEnabled: row.is_bot ? Boolean(row.bot_enabled) : null,
    reportCount: Number(row.report_count ?? 0),
    figaBestScore:
      row.figa_best_score && Number(row.figa_best_score) > 0
        ? row.figa_best_score
        : null,
    figaHasSuspectRuns: suspectCount > 0,
  };
}

export async function queryAdminPlayerList(
  opts: AdminPlayerListOpts,
): Promise<{
  players: AdminPlayerListItem[];
  total: number;
  query: string;
  limit: number;
  offset: number;
  sort: AdminPlayerSortKey;
  order: AdminPlayerSortOrder;
}> {
  const q = opts.query.trim();
  const limit = Math.min(Math.max(1, opts.limit ?? 40), 100);
  const offset = Math.max(0, opts.offset ?? 0);
  const sort: AdminPlayerSortKey = isAdminPlayerSortKey(opts.sort ?? "")
    ? (opts.sort as AdminPlayerSortKey)
    : "createdAt";
  const order: AdminPlayerSortOrder =
    opts.order === "asc" || opts.order === "desc" ? opts.order : "desc";

  const params: unknown[] = [GAMBERO_ACCOUNT_ID];
  let where = `WHERE a.is_npc = FALSE AND a.id <> $1::uuid`;
  if (q) {
    params.push(`%${q.toLowerCase()}%`);
    where += ` AND (
      lower(a.email) LIKE $2
      OR (p.nick_lower IS NOT NULL AND p.nick_lower LIKE $2)
    )`;
  }

  const countRes = await pool.query<{ total: string }>(
    `SELECT COUNT(*)::text AS total
     FROM accounts a
     LEFT JOIN userfaces_profiles p ON p.account_id = a.id
     ${where}`,
    params,
  );
  const total = Number(countRes.rows[0]?.total ?? 0);

  const listParams = [...params, limit, offset];
  const limitPh = `$${listParams.length - 1}`;
  const offsetPh = `$${listParams.length}`;
  const orderBy = sortSql(sort, order);

  const { rows } = await pool.query<ListRow>(
    `SELECT a.id, a.email, a.is_admin, a.blocked_at, a.anonymized_at, a.is_bot,
            bot.enabled AS bot_enabled, a.created_at,
            p.nick, ps.money::text AS money,
            COALESCE(ps.memory_used, 0) AS memory_used,
            ${SERVER_LEVEL_SELECT},
            stock.stock_shares, stock.stock_positions,
            stock.stock_market_value, stock.stock_cost_basis,
            pc.id::text AS company_id, pc.name AS company_name, ce.is_founder,
            syn.syndicate_name, syn.syndicate_role,
            agents.ai_agent_count, apps.installed_app_count,
            sess.last_access_at, am.muted_until,
            reps.report_count,
            fp.best_score::text AS figa_best_score,
            figa_s.figa_suspect_count
     FROM accounts a
     LEFT JOIN userfaces_profiles p ON p.account_id = a.id
     LEFT JOIN player_state ps ON ps.account_id = a.id
     LEFT JOIN player_bots bot ON bot.account_id = a.id
     ${STOCK_LATERAL}
     ${COMPANY_JOINS}
     ${SYNDICATE_LATERAL}
     ${AGG_LATERAL}
     ${where}
     ORDER BY ${orderBy}
     LIMIT ${limitPh} OFFSET ${offsetPh}`,
    listParams,
  );

  return {
    players: rows.map(rowToListItem),
    total,
    query: q,
    limit,
    offset,
    sort,
    order,
  };
}

async function loadRecentActions(
  accountId: string,
): Promise<AdminRecentAction[]> {
  const { rows: moneyRows } = await pool.query<{
    id: string;
    amount: string;
    balance_after: string;
    kind: string;
    memo: string;
    created_at: Date;
  }>(
    `SELECT id, amount::text, balance_after::text, kind, memo, created_at
     FROM money_ledger
     WHERE account_id = $1
     ORDER BY created_at DESC
     LIMIT 20`,
    [accountId],
  );

  const { rows: hackRows } = await pool.query<{
    id: string;
    hack_type: string;
    target_label: string;
    status: string;
    created_at: Date;
    ends_at: Date | null;
  }>(
    `SELECT id, hack_type, target_label, status, created_at, ends_at
     FROM hack_jobs
     WHERE attacker_id = $1 AND agent_id IS NULL AND helper_id IS NULL
     ORDER BY created_at DESC
     LIMIT 20`,
    [accountId],
  );

  const actions: AdminRecentAction[] = [
    ...moneyRows.map(
      (row): AdminRecentAction => ({
        kind: "money",
        id: row.id,
        amount: Number(row.amount),
        balanceAfter: Number(row.balance_after),
        ledgerKind: row.kind,
        memo: row.memo,
        createdAt: row.created_at.toISOString(),
      }),
    ),
    ...hackRows.map(
      (row): AdminRecentAction => ({
        kind: "hack",
        id: row.id,
        hackType: row.hack_type,
        targetLabel: row.target_label,
        status: row.status,
        createdAt: row.created_at.toISOString(),
        endedAt: row.ends_at ? row.ends_at.toISOString() : null,
      }),
    ),
  ];

  actions.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  return actions.slice(0, 30);
}

type DetailRow = ListRow & {
  syndicate_id: string | null;
  vault_money: string | null;
  member_count: string | null;
  chat_count: string | null;
};

export async function queryAdminPlayerDetail(
  targetAccountId: string,
): Promise<AdminPlayerDetail> {
  if (targetAccountId === GAMBERO_ACCOUNT_ID) {
    throw httpError("Player not found", 404);
  }

  const { rows } = await pool.query<DetailRow>(
    `SELECT a.id, a.email, a.is_admin, a.blocked_at, a.anonymized_at, a.is_bot,
            bot.enabled AS bot_enabled, a.created_at,
            p.nick, ps.money::text AS money,
            COALESCE(ps.memory_used, 0) AS memory_used,
            ${SERVER_LEVEL_SELECT},
            stock.stock_shares, stock.stock_positions,
            stock.stock_market_value, stock.stock_cost_basis,
            pc.id::text AS company_id, pc.name AS company_name, ce.is_founder,
            syn.syndicate_name, syn.syndicate_role, syn.syndicate_id,
            syn.vault_money, syn.member_count, syn.chat_count,
            agents.ai_agent_count, apps.installed_app_count,
            sess.last_access_at, am.muted_until,
            reps.report_count,
            fp.best_score::text AS figa_best_score,
            figa_s.figa_suspect_count
     FROM accounts a
     LEFT JOIN userfaces_profiles p ON p.account_id = a.id
     LEFT JOIN player_state ps ON ps.account_id = a.id
     LEFT JOIN player_bots bot ON bot.account_id = a.id
     ${STOCK_LATERAL}
     ${COMPANY_JOINS}
     ${SYNDICATE_LATERAL}
     ${AGG_LATERAL}
     WHERE a.id = $1 AND a.is_npc = FALSE`,
    [targetAccountId],
  );
  const row = rows[0];
  if (!row) {
    throw httpError("Player not found", 404);
  }

  const listBase = rowToListItem(row);
  const installedApps = await listInstalledAppIds(targetAccountId);
  const installedSet = new Set<string>(installedApps);
  const unlockableApps = STORE_CATALOG_IDS.filter((id) => !installedSet.has(id));
  const recentActions = await loadRecentActions(targetAccountId);
  const stockHoldings = await listHoldingsDetailForAdmin(targetAccountId);
  const listedCompanies = await listListedCompaniesForAdmin();

  let amarketAudit: AdminPlayerDetail["amarketAudit"] = [];
  try {
    const { listAmarketAuditForAdmin } = await import("./amarket.js");
    amarketAudit = await listAmarketAuditForAdmin(targetAccountId, 40);
  } catch {
    amarketAudit = [];
  }

  let figaAudit: AdminPlayerDetail["figaAudit"] = [];
  try {
    const { listFigaAuditForAdmin } = await import("./figa.js");
    figaAudit = await listFigaAuditForAdmin(targetAccountId, 40);
  } catch {
    figaAudit = [];
  }

  let syndicate: AdminSyndicateSummary | null = null;
  if (row.syndicate_id && row.syndicate_name && row.syndicate_role) {
    syndicate = {
      syndicateId: row.syndicate_id,
      name: row.syndicate_name,
      role: row.syndicate_role,
      vaultMoney: Number(row.vault_money ?? 0),
      memberCount: Number(row.member_count ?? 0),
      chatMessageCount: Number(row.chat_count ?? 0),
    };
  }

  const suspectCount = Number(row.figa_suspect_count ?? 0);

  return {
    accountId: listBase.accountId,
    nick: listBase.nick,
    email: listBase.email,
    money: listBase.money,
    netWorth: listBase.netWorth,
    playerLevel: listBase.playerLevel,
    serverLevels: listBase.serverLevels,
    stock: listBase.stock,
    stockHoldings,
    listedCompanies,
    isAdmin: listBase.isAdmin,
    blocked: listBase.blocked,
    blockedAt: row.blocked_at ? row.blocked_at.toISOString() : null,
    muted: listBase.muted,
    mutedUntil: listBase.mutedUntil,
    anonymizedAt: listBase.anonymizedAt,
    isBot: listBase.isBot,
    botEnabled: listBase.botEnabled,
    reportCount: listBase.reportCount,
    lastAccessAt: listBase.lastAccessAt,
    createdAt: listBase.createdAt,
    installedApps,
    unlockableApps,
    company: listBase.company,
    aiAgentCount: listBase.aiAgentCount,
    figaBestScore: listBase.figaBestScore,
    figaHasSuspectRuns: suspectCount > 0,
    figaSuspectRunCount: suspectCount,
    recentActions,
    amarketAudit,
    figaAudit,
    syndicate,
  };
}

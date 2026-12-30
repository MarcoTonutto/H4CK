/**
 * MoneyBank ledger kinds, balance series helper, and bank summary API.
 */

export type LedgerKind =
  | "salary_full"
  | "salary_partial"
  | "store_install"
  | "server_purchase"
  | "server_upgrade"
  | "backup"
  | "scam_loot"
  | "scam_loss"
  | "npc_data_sale"
  | "market_sale"
  | "market_buy"
  | "market_fee"
  | "bounty_escrow"
  | "bounty_payout"
  | "bounty_refund"
  | "company_found"
  | "company_invest"
  | "company_seat_open"
  | "company_hq_move"
  | "company_debt"
  | "company_salary"
  | "ai_agent_buy"
  | "ai_agent_run"
  | "ai_agent_upgrade"
  | "ai_helper_buy"
  | "ai_helper_run"
  | "ai_helper_upgrade"
  | "casyno_bet"
  | "casyno_win"
  | "casyno_jackpot"
  | "server_upkeep"
  | "bitch_continuous_delete"
  | "bitch_continuous_delete_upgrade"
  | "bitch_change_all"
  | "hidden_port"
  | "sabotage"
  | "block_services"
  | "electoral_interference"
  | "counter_hack"
  | "figa_champion"
  | "stock_buy"
  | "stock_sell"
  | "stock_fee"
  | "stock_dividend"
  | "stock_delist_refund"
  | "amarket_pack"
  | "amarket_series_prize"
  | "amarket_buy"
  | "amarket_sale"
  | "amarket_bounty_escrow"
  | "amarket_bounty_payout"
  | "amarket_bounty_refund"
  | "amarket_store_buy"
  | "dev_cheat"
  | "admin_adjust"
  | "mission_reward"
  | "mail_send"
  | "mail_receive"
  | "virus_camouflage"
  | "virus_loot"
  | "antivirus_scan"
  | "antivirus_remove"
  | "balance_change";

/**
 * DEV-only MoneyBank grant per click (never auto-applied; NODE_ENV=production
 * hard-off). Enough for BigBlackMarket unlock + server/backup buffer.
 */
export const DEV_MONEY_GRANT = 1_000_000;

export interface LedgerEntry {
  id: string;
  amount: number;
  balanceAfter: number;
  kind: LedgerKind | string;
  memo: string;
  createdAt: string;
}

/** One point on a balance-over-time line chart */
export interface BalancePoint {
  /** YYYY-MM-DD label day (UTC / game day) */
  dayUtc: string;
  /** ISO timestamp used for chronological ordering */
  at: string;
  /** Account / company cash after this ledger row */
  balance: number;
}

/**
 * Build a chronological balance series from ledger rows that carry
 * `balanceAfter`. Prefers `gameDay` for the tick label when present
 * (company cash ledger); otherwise uses the `createdAt` date.
 * Input order does not matter; output is oldest to newest.
 */
export function balanceSeriesFromLedger(
  ledger: ReadonlyArray<{
    balanceAfter: number;
    createdAt: string;
    gameDay?: string | null;
  }>,
): BalancePoint[] {
  const points: BalancePoint[] = [];
  for (const entry of ledger) {
    if (!Number.isFinite(entry.balanceAfter)) continue;
    const fromGame =
      entry.gameDay && /^\d{4}-\d{2}-\d{2}$/.test(entry.gameDay)
        ? entry.gameDay
        : null;
    const dayUtc = fromGame ?? entry.createdAt.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dayUtc)) continue;
    points.push({
      dayUtc,
      at: entry.createdAt,
      balance: entry.balanceAfter,
    });
  }
  return points.sort((a, b) => {
    if (a.at < b.at) return -1;
    if (a.at > b.at) return 1;
    return a.dayUtc < b.dayUtc ? -1 : a.dayUtc > b.dayUtc ? 1 : 0;
  });
}

export interface BankSummaryResponse {
  money: number;
  ledger: LedgerEntry[];
  gameDayUtc: string;
  /**
   * Present only when server DEV cheats are active
   * (NODE_ENV=development or DEV_CHEATS=1; never in production).
   */
  devCheats?: boolean;
  /** Amount credited per explicit DEV grant click (only if devCheats). */
  devMoneyGrant?: number;
}

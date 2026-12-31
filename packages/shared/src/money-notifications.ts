/**
 * MoneyBank ledger → OS notification copy helpers.
 * Server emits one alert per ledger row (with short burst folding).
 */

import { formatMoney } from "./format-number.js";

/** Fold same-kind money alerts for one account within this window. */
export const MONEY_NOTIFY_GROUP_WINDOW_MS = 2_000;

export type MoneyOsNotificationKind = "salary" | "money_move";

/** Format a signed money amount with thousands separators. */
export function formatMoneySigned(amount: number): string {
  const formatted = formatMoney(Math.abs(amount));
  return amount >= 0 ? `+${formatted}` : `-${formatted}`;
}

/** Short player-facing reason for a ledger kind (+ optional memo). */
export function moneyMoveReason(kind: string, memo: string): string {
  const trimmed = memo.trim();

  switch (kind) {
    case "salary_full":
      return trimmed || "Salary";
    case "salary_partial":
      return trimmed || "Absence salary";
    case "store_install":
      return trimmed.replace(/^Installed\s+/i, "Store: ") || "Store purchase";
    case "server_purchase":
      return trimmed || "ServerHub purchase";
    case "server_upgrade":
      return trimmed || "ServerHub upgrade";
    case "backup":
      return trimmed || "ServerHub backup";
    case "server_upkeep":
      return trimmed || "ServerHub upkeep";
    case "scam_loot":
      return trimmed || "Scam income";
    case "scam_loss":
      return trimmed || "Scam loss";
    case "npc_data_sale": {
      const m = /×(\d+)/.exec(trimmed);
      const qty = m?.[1];
      const label = trimmed
        .replace(/^NPC buyer\s*·\s*/i, "")
        .replace(/\s*×\d+\s*$/i, "")
        .trim();
      if (qty && label) return `sold ${formatMoney(Number(qty))} data on ${label}`;
      if (qty) return `sold ${formatMoney(Number(qty))} data to a character`;
      return trimmed || "sold data to a character";
    }
    case "market_sale":
      return trimmed || "BigBlackMarket sale";
    case "market_buy":
      return trimmed || "BigBlackMarket purchase";
    case "market_fee":
      return trimmed || "BigBlackMarket fee";
    case "bounty_escrow":
      return trimmed || "BigBlackMarket bounty posted";
    case "bounty_payout":
      return trimmed || "BigBlackMarket bounty filled";
    case "bounty_refund":
      return trimmed || "BigBlackMarket bounty refund";
    case "amarket_pack":
      return trimmed || "Card pack";
    case "amarket_series_prize":
      return trimmed || "Card set prize";
    case "amarket_buy":
      return trimmed || "Card purchase";
    case "amarket_sale":
      return trimmed || "Card sale";
    case "amarket_bounty_escrow":
      return trimmed || "Card bounty posted";
    case "amarket_bounty_payout":
      return trimmed || "Card bounty filled";
    case "amarket_bounty_refund":
      return trimmed || "Card bounty refund";
    case "amarket_store_buy":
      return trimmed || "Official card Store";
    case "company_found":
      return trimmed || "Company founding";
    case "company_invest":
      return trimmed || "Company investment";
    case "company_seat_open":
      return trimmed || "Company seat";
    case "company_hq_move":
      return trimmed || "Company HQ move";
    case "company_debt":
      return trimmed || "Company debt";
    case "company_salary":
      return trimmed || "Company salary";
    case "ai_agent_buy":
      return trimmed || "DataCrawlers purchase";
    case "ai_agent_run":
      return trimmed || "DataCrawlers run cost";
    case "ai_agent_upgrade":
      return trimmed || "DataCrawlers Data Yield upgrade";
    case "ai_helper_buy":
      return trimmed || "AIHelpers purchase";
    case "ai_helper_run":
      return trimmed || "AIHelpers run cost";
    case "ai_helper_upgrade":
      return trimmed || "AIHelpers upgrade";
    case "casyno_bet":
      return trimmed || "Casyno spin";
    case "casyno_win":
      return trimmed || "Casyno win";
    case "casyno_jackpot":
      return trimmed || "Casyno jackpot won";
    case "bitch_continuous_delete":
      return trimmed || "B.I.T.C.H. continuous delete";
    case "bitch_continuous_delete_upgrade":
      return trimmed || "B.I.T.C.H. continuous delete upgrade";
    case "bitch_change_all":
      return trimmed || "B.I.T.C.H. change all";
    case "hidden_port":
      return trimmed.replace(/^Hidden Port\b/i, "Hidden Port") || "Hidden Port";
    case "sabotage":
      return trimmed || "Sabotage";
    case "block_services":
      return trimmed || "Block Services";
    case "electoral_interference":
      return trimmed || "Electoral Interference";
    case "counter_hack":
      return trimmed || "Counter-hack";
    case "figa_champion":
      return trimmed || "F.I.G.A. champion prize";
    case "stock_buy":
      return trimmed || "Stock&Tonic purchase";
    case "stock_sell":
      return trimmed || "Stock&Tonic sale";
    case "stock_fee":
      return trimmed || "Stock&Tonic fee";
    case "stock_dividend":
      return trimmed || "Stock&Tonic dividend";
    case "stock_delist_refund":
      return trimmed || "Stock&Tonic delist refund";
    case "dev_cheat":
      return trimmed || "DEV money grant";
    case "admin_adjust":
      return trimmed || "Admin money change";
    default:
      return trimmed || kind.replace(/_/g, " ");
  }
}

export function moneyNotificationOsKind(kind: string): MoneyOsNotificationKind {
  return kind === "salary_full" || kind === "salary_partial"
    ? "salary"
    : "money_move";
}

/**
 * Build title/body for a money alert.
 * Single move: "+1.500 money" / "sold 15 data on DunaTheDog".
 * Grouped burst: title keeps net signed total; body notes the count.
 */
export function moneyNotificationCopy(opts: {
  amount: number;
  kind: string;
  memo: string;
  groupedCount?: number;
}): { osKind: MoneyOsNotificationKind; title: string; body: string } {
  const groupedCount = Math.max(1, opts.groupedCount ?? 1);
  const osKind = moneyNotificationOsKind(opts.kind);
  const signed = formatMoneySigned(opts.amount);
  const reason = moneyMoveReason(opts.kind, opts.memo);

  if (osKind === "salary") {
    const title =
      opts.kind === "salary_partial"
        ? "Pay after a missed day"
        : "Salary deposited";
    const body =
      groupedCount > 1
        ? `${signed} money (${groupedCount} deposits): ${reason}`
        : `${signed} money: ${reason}`;
    return { osKind, title, body };
  }

  const title = `${signed} money`;
  const body =
    groupedCount > 1 ? `${reason} (${groupedCount} moves)` : reason;
  return { osKind, title, body };
}

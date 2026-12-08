/** Row shapes shared across Entrepeniour economy modules. */
export interface CompanyRow {
  id: string;
  owner_account_id: string;
  name: string;
  hq_nation_id: string;
  sector_id: string;
  founded_at: Date;
  cash: string;
  stock_buyback_reserve?: string;
  seats_opened_count?: number;
  negative_since_game_day?: string | null;
  negative_warning_sent?: boolean;
}

export interface EmployeeRow {
  company_id: string;
  account_id: string;
  productivity: number;
  last_prod_game_day: string | null;
  is_founder: boolean;
  daily_salary: number;
  absence_days: number;
  nick: string | null;
}

export interface SeatRow {
  id: string;
  company_id: string;
  nation_id: string;
  is_hq: boolean;
  opened_at: Date;
}

export interface CompanyLedgerRow {
  id: string;
  amount: string;
  balance_after: string;
  kind: string;
  memo: string;
  game_day: string | null;
  created_at: Date;
}

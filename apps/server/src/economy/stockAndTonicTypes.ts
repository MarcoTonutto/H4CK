/** SQL row shapes for Stock&Tonic. */

export interface StockListingRow {
  id: string;
  company_id: string | null;
  founder_account_id: string;
  status: "listed" | "delisted";
  total_shares: string;
  bank_inventory: string;
  price: string;
  fair_value: string;
  net_ema: number;
  day_close_reference: string;
  listed_at: Date;
  listed_game_day: string;
  founder_sell_unlock_game_day: string;
  delisted_at: Date | null;
  delisted_game_day: string | null;
  dividend_per_share: string;
  dividend_frequency: string;
  dividend_value_locked_until: string | null;
  last_auto_dividend_game_day: string | null;
  /** Snapshot columns (survive company delete). */
  company_name: string;
  sector_id: string;
  /** From live company join; 0 / missing when archived. */
  buyback_reserve?: string | null;
}

export interface StockHoldingRow {
  listing_id: string;
  account_id: string;
  shares: string;
  company_id?: string;
  company_name?: string;
  price?: string;
}

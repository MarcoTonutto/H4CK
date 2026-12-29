-- Stock&Tonic: daily per-player per-title trade count is read from stock_trades.
-- Index the lookup used after each buy or sell in the current UTC game day.

CREATE INDEX IF NOT EXISTS stock_trades_account_listing_created_idx
  ON stock_trades (account_id, listing_id, created_at);

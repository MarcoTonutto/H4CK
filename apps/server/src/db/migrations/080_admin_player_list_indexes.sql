-- Admin player list: indexes for last-access and money/net-worth sorts.
-- 079 is reserved by account legal (privacy / anonymization) on another branch.

CREATE INDEX IF NOT EXISTS sessions_account_created_idx
  ON sessions (account_id, created_at DESC);

CREATE INDEX IF NOT EXISTS player_state_money_idx
  ON player_state (money DESC);

CREATE INDEX IF NOT EXISTS stock_holdings_listed_account_idx
  ON stock_holdings (account_id)
  WHERE shares > 0;

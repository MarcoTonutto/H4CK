-- Locked Stock&Tonic bank buyback reserve (separate from free company cash).
-- Funded at IPO as the bank share fraction of cash; pays player→bank sells only.

ALTER TABLE player_companies
  ADD COLUMN IF NOT EXISTS stock_buyback_reserve BIGINT NOT NULL DEFAULT 0
    CHECK (stock_buyback_reserve >= 0);

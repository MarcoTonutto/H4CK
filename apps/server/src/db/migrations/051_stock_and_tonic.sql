-- Stock&Tonic: player-company listings, holdings, price/dividend history.

CREATE TABLE IF NOT EXISTS stock_listings (
  id                              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id                      UUID NOT NULL UNIQUE
    REFERENCES player_companies(id) ON DELETE CASCADE,
  founder_account_id              UUID NOT NULL
    REFERENCES accounts(id) ON DELETE CASCADE,
  status                          TEXT NOT NULL DEFAULT 'listed'
    CHECK (status IN ('listed', 'delisted')),
  total_shares                    BIGINT NOT NULL CHECK (total_shares > 0),
  bank_inventory                  BIGINT NOT NULL CHECK (bank_inventory >= 0),
  price                           BIGINT NOT NULL CHECK (price >= 1),
  fair_value                      BIGINT NOT NULL CHECK (fair_value >= 1),
  net_ema                         DOUBLE PRECISION NOT NULL DEFAULT 0,
  day_close_reference             BIGINT NOT NULL CHECK (day_close_reference >= 1),
  listed_at                       TIMESTAMPTZ NOT NULL DEFAULT now(),
  listed_game_day                 DATE NOT NULL,
  founder_sell_unlock_game_day    DATE NOT NULL,
  delisted_at                     TIMESTAMPTZ,
  delisted_game_day               DATE,
  dividend_per_share              BIGINT NOT NULL DEFAULT 0
    CHECK (dividend_per_share >= 0),
  dividend_frequency              TEXT NOT NULL DEFAULT 'weekly'
    CHECK (dividend_frequency IN ('daily', 'weekly', 'biweekly', 'monthly')),
  dividend_value_locked_until     DATE,
  last_auto_dividend_game_day     DATE,
  created_at                      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS stock_listings_status_idx
  ON stock_listings (status, listed_at DESC);

CREATE INDEX IF NOT EXISTS stock_listings_founder_idx
  ON stock_listings (founder_account_id);

CREATE TABLE IF NOT EXISTS stock_holdings (
  listing_id    UUID NOT NULL REFERENCES stock_listings(id) ON DELETE CASCADE,
  account_id    UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  shares        BIGINT NOT NULL CHECK (shares >= 0),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (listing_id, account_id)
);

CREATE INDEX IF NOT EXISTS stock_holdings_account_idx
  ON stock_holdings (account_id);

CREATE TABLE IF NOT EXISTS stock_price_history (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id    UUID NOT NULL REFERENCES stock_listings(id) ON DELETE CASCADE,
  price         BIGINT NOT NULL CHECK (price >= 1),
  fair_value    BIGINT NOT NULL CHECK (fair_value >= 1),
  reason        TEXT NOT NULL DEFAULT 'tick',
  game_day      DATE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS stock_price_history_listing_created_idx
  ON stock_price_history (listing_id, created_at ASC);

CREATE TABLE IF NOT EXISTS stock_dividend_history (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id    UUID NOT NULL REFERENCES stock_listings(id) ON DELETE CASCADE,
  per_share     BIGINT NOT NULL CHECK (per_share >= 0),
  total_paid    BIGINT NOT NULL CHECK (total_paid >= 0),
  kind          TEXT NOT NULL CHECK (kind IN ('automatic', 'manual')),
  game_day      DATE NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS stock_dividend_history_listing_created_idx
  ON stock_dividend_history (listing_id, created_at ASC);

CREATE TABLE IF NOT EXISTS stock_trades (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id      UUID NOT NULL REFERENCES stock_listings(id) ON DELETE CASCADE,
  account_id      UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  side            TEXT NOT NULL CHECK (side IN ('buy', 'sell')),
  qty             BIGINT NOT NULL CHECK (qty > 0),
  price           BIGINT NOT NULL CHECK (price >= 1),
  notional        BIGINT NOT NULL CHECK (notional >= 0),
  fee             BIGINT NOT NULL CHECK (fee >= 0),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS stock_trades_listing_created_idx
  ON stock_trades (listing_id, created_at DESC);

CREATE INDEX IF NOT EXISTS stock_trades_account_created_idx
  ON stock_trades (account_id, created_at DESC);

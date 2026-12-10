-- Amarket collectible cards: inventory, pack daily counters, listings, bounties, audit.

ALTER TABLE player_state
  ADD COLUMN IF NOT EXISTS amarket_last_login_card_day date;

CREATE TABLE IF NOT EXISTS amarket_holdings (
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  card_id text NOT NULL,
  qty integer NOT NULL CHECK (qty >= 0),
  listed_qty integer NOT NULL DEFAULT 0 CHECK (listed_qty >= 0),
  PRIMARY KEY (account_id, card_id),
  CHECK (listed_qty <= qty)
);

CREATE TABLE IF NOT EXISTS amarket_series_prizes (
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  series_id text NOT NULL,
  amount integer NOT NULL CHECK (amount > 0),
  claimed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, series_id)
);

CREATE TABLE IF NOT EXISTS amarket_pack_opens (
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  game_day date NOT NULL,
  pack_kind text NOT NULL CHECK (pack_kind IN ('standard', 'premium')),
  opened_count integer NOT NULL DEFAULT 0 CHECK (opened_count >= 0),
  PRIMARY KEY (account_id, game_day, pack_kind)
);

CREATE TABLE IF NOT EXISTS amarket_card_listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  card_id text NOT NULL,
  qty integer NOT NULL CHECK (qty > 0),
  price bigint NOT NULL CHECK (price >= 0),
  status text NOT NULL CHECK (status IN ('active', 'sold', 'expired', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  sold_at timestamptz,
  buyer_account_id uuid REFERENCES accounts(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS amarket_card_listings_active_idx
  ON amarket_card_listings (status, expires_at)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS amarket_card_listings_seller_idx
  ON amarket_card_listings (seller_account_id, status);

CREATE INDEX IF NOT EXISTS amarket_card_listings_card_sold_idx
  ON amarket_card_listings (card_id, sold_at DESC)
  WHERE status = 'sold';

CREATE TABLE IF NOT EXISTS amarket_card_bounties (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poster_account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  card_id text NOT NULL,
  qty integer NOT NULL CHECK (qty > 0),
  price bigint NOT NULL CHECK (price >= 0),
  escrow_amount bigint NOT NULL CHECK (escrow_amount >= 0),
  status text NOT NULL CHECK (status IN ('active', 'filled', 'expired', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  filled_at timestamptz,
  filler_account_id uuid REFERENCES accounts(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS amarket_card_bounties_active_idx
  ON amarket_card_bounties (status, expires_at)
  WHERE status = 'active';

CREATE TABLE IF NOT EXISTS amarket_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS amarket_audit_log_account_idx
  ON amarket_audit_log (account_id, created_at DESC);

CREATE INDEX IF NOT EXISTS amarket_audit_log_created_idx
  ON amarket_audit_log (created_at DESC);

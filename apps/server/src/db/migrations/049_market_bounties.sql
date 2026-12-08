-- BigBlackMarket data bounties (buy orders).
-- Poster escrows buyer total at post; filler sells exact qty at list price.
-- Same TTL and fee rate as market_listings (no new design numbers).

CREATE TABLE IF NOT EXISTS market_bounties (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  poster_account_id   UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  subject_kind        TEXT NOT NULL
    CHECK (subject_kind IN ('player', 'company', 'state')),
  subject_id          TEXT NOT NULL,
  subject_label       TEXT NOT NULL,
  data_qty            INT NOT NULL CHECK (data_qty > 0),
  price               BIGINT NOT NULL CHECK (price >= 0),
  escrow_amount       BIGINT NOT NULL CHECK (escrow_amount >= 0),
  status              TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'filled', 'expired', 'cancelled')),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at          TIMESTAMPTZ NOT NULL,
  filled_at           TIMESTAMPTZ,
  filler_account_id   UUID REFERENCES accounts(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS market_bounties_active_expires_idx
  ON market_bounties (expires_at)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS market_bounties_poster_idx
  ON market_bounties (poster_account_id, created_at DESC);

CREATE INDEX IF NOT EXISTS market_bounties_subject_idx
  ON market_bounties (subject_kind, subject_id)
  WHERE status = 'active';

-- BigBlackMarket becomes the only market and inventory.
-- Amarket stays in history tables. Existing Amarket unlocks are not refunded.
-- Virus listings move onto BigBlackMarket. Virus bounties reuse listing fee and lifetime.

UPDATE viruses
SET status = 'listed_market',
    updated_at = now()
WHERE status = 'listed_amarket';

ALTER TABLE viruses
  DROP CONSTRAINT IF EXISTS viruses_status_check;

ALTER TABLE viruses
  ADD CONSTRAINT viruses_status_check
  CHECK (status IN (
    'crafting', 'ready', 'camouflaging', 'camouflaged',
    'listed_market', 'in_mail', 'consumed'
  ));

CREATE TABLE IF NOT EXISTS market_virus_bounties (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  poster_account_id   UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  virus_type          TEXT NOT NULL
    CHECK (virus_type IN (
      'cash_siphon', 'data_siphon', 'slow_hack', 'dull_hack', 'thin_loot'
    )),
  qty                 INT NOT NULL CHECK (qty > 0),
  price               BIGINT NOT NULL CHECK (price >= 0),
  escrow_amount       BIGINT NOT NULL CHECK (escrow_amount >= 0),
  status              TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'filled', 'expired', 'cancelled')),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at          TIMESTAMPTZ NOT NULL,
  filled_at           TIMESTAMPTZ,
  filler_account_id   UUID REFERENCES accounts(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS market_virus_bounties_active_expires_idx
  ON market_virus_bounties (expires_at)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS market_virus_bounties_poster_idx
  ON market_virus_bounties (poster_account_id, created_at DESC);

CREATE INDEX IF NOT EXISTS market_virus_bounties_type_idx
  ON market_virus_bounties (virus_type)
  WHERE status = 'active';

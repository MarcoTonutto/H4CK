-- BigBlackMarket P2P data listings.
-- Packets stay in seller memory until sold; listings expire after 7 days.

CREATE TABLE IF NOT EXISTS market_listings (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_account_id   UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  packet_id           UUID NOT NULL REFERENCES data_packets(id) ON DELETE CASCADE,
  subject_kind        TEXT NOT NULL
    CHECK (subject_kind IN ('npc', 'player', 'company', 'state')),
  subject_id          TEXT NOT NULL,
  subject_label       TEXT NOT NULL,
  data_qty            INT NOT NULL CHECK (data_qty > 0),
  price               BIGINT NOT NULL CHECK (price >= 0),
  status              TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'sold', 'expired', 'cancelled')),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at          TIMESTAMPTZ NOT NULL,
  sold_at             TIMESTAMPTZ,
  buyer_account_id    UUID REFERENCES accounts(id) ON DELETE SET NULL
);

-- One active listing per packet
CREATE UNIQUE INDEX IF NOT EXISTS market_listings_active_packet_uidx
  ON market_listings (packet_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS market_listings_active_expires_idx
  ON market_listings (expires_at)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS market_listings_seller_idx
  ON market_listings (seller_account_id, created_at DESC);

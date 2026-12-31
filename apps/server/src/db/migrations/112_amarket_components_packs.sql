-- Amarket returns as a free weekly shop. Packs and ServerHub components
-- become inventory objects. Game card sales leave BigBlackMarket.

ALTER TABLE viruses
  DROP CONSTRAINT IF EXISTS viruses_disguise_kind_check;

ALTER TABLE viruses
  ADD CONSTRAINT viruses_disguise_kind_check
  CHECK (
    disguise_kind IS NULL
    OR disguise_kind IN ('card', 'data', 'card_and_data', 'pack', 'component')
  );

ALTER TABLE viruses
  ADD COLUMN IF NOT EXISTS disguise_pack_id UUID,
  ADD COLUMN IF NOT EXISTS disguise_component_id UUID;

CREATE TABLE IF NOT EXISTS inventory_packs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  pack_kind TEXT NOT NULL CHECK (pack_kind IN ('standard', 'premium')),
  status TEXT NOT NULL DEFAULT 'held'
    CHECK (status IN ('held', 'listed', 'in_mail', 'camouflaging', 'consumed')),
  listing_id UUID,
  reserved_virus_id UUID REFERENCES viruses(id) ON DELETE SET NULL,
  infection_active BOOLEAN NOT NULL DEFAULT FALSE,
  infection_virus_id UUID REFERENCES viruses(id) ON DELETE SET NULL,
  infection_creator_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
  infection_camouflager_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
  infection_virus_type TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS inventory_packs_owner_idx
  ON inventory_packs (account_id, status);

CREATE TABLE IF NOT EXISTS inventory_components (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  component_kind TEXT NOT NULL
    CHECK (component_kind IN (
      'hard_disk', 'processor', 'network_card', 'firewall_module', 'decoder'
    )),
  component_level INT NOT NULL CHECK (component_level BETWEEN 1 AND 5),
  status TEXT NOT NULL DEFAULT 'held'
    CHECK (status IN ('held', 'listed', 'in_mail', 'camouflaging', 'consumed')),
  listing_id UUID,
  reserved_virus_id UUID REFERENCES viruses(id) ON DELETE SET NULL,
  infection_active BOOLEAN NOT NULL DEFAULT FALSE,
  infection_virus_id UUID REFERENCES viruses(id) ON DELETE SET NULL,
  infection_creator_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
  infection_camouflager_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
  infection_virus_type TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS inventory_components_owner_idx
  ON inventory_components (account_id, status);

CREATE TABLE IF NOT EXISTS market_object_listings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  object_kind TEXT NOT NULL CHECK (object_kind IN ('pack', 'component')),
  object_id UUID NOT NULL,
  price BIGINT NOT NULL CHECK (price >= 1),
  status TEXT NOT NULL CHECK (status IN ('active', 'sold', 'expired', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  sold_at TIMESTAMPTZ,
  buyer_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
  infection_active BOOLEAN NOT NULL DEFAULT FALSE,
  infection_virus_id UUID,
  infection_creator_account_id UUID,
  infection_camouflager_account_id UUID,
  infection_virus_type TEXT
);

CREATE INDEX IF NOT EXISTS market_object_listings_active_idx
  ON market_object_listings (status, expires_at)
  WHERE status = 'active';

ALTER TABLE mail_messages
  ADD COLUMN IF NOT EXISTS pack_id UUID,
  ADD COLUMN IF NOT EXISTS component_id UUID;

ALTER TABLE inventory_item_locks
  DROP CONSTRAINT IF EXISTS inventory_item_locks_item_kind_check;

ALTER TABLE inventory_item_locks
  ADD CONSTRAINT inventory_item_locks_item_kind_check
  CHECK (item_kind IN ('data', 'card', 'virus', 'pack', 'component'));

CREATE TABLE IF NOT EXISTS amarket_shop_weeks (
  week_start DATE PRIMARY KEY,
  connected_players INT NOT NULL CHECK (connected_players >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS amarket_shop_stock (
  week_start DATE NOT NULL REFERENCES amarket_shop_weeks(week_start) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  stock INT NOT NULL CHECK (stock >= 0),
  remaining INT NOT NULL CHECK (remaining >= 0),
  PRIMARY KEY (week_start, sku),
  CHECK (remaining <= stock)
);

CREATE TABLE IF NOT EXISTS amarket_shop_purchases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  week_start DATE NOT NULL,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  price BIGINT NOT NULL CHECK (price > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS amarket_shop_purchases_week_idx
  ON amarket_shop_purchases (week_start, sku);

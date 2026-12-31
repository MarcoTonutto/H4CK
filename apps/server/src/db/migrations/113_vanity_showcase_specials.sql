-- Vanity: UserFaces showcase, 50 special objects, 5 ultra rare cards.

ALTER TABLE data_packets
  ADD COLUMN IF NOT EXISTS showcased BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE inventory_packs
  DROP CONSTRAINT IF EXISTS inventory_packs_status_check;
ALTER TABLE inventory_packs
  ADD CONSTRAINT inventory_packs_status_check
  CHECK (status IN ('held', 'listed', 'in_mail', 'camouflaging', 'consumed', 'showcased'));

ALTER TABLE inventory_components
  DROP CONSTRAINT IF EXISTS inventory_components_status_check;
ALTER TABLE inventory_components
  ADD CONSTRAINT inventory_components_status_check
  CHECK (status IN ('held', 'listed', 'in_mail', 'camouflaging', 'consumed', 'showcased'));

ALTER TABLE viruses
  DROP CONSTRAINT IF EXISTS viruses_status_check;
ALTER TABLE viruses
  ADD CONSTRAINT viruses_status_check
  CHECK (status IN (
    'crafting', 'ready', 'camouflaging', 'camouflaged',
    'listed_market', 'in_mail', 'consumed', 'showcased'
  ));

ALTER TABLE viruses
  DROP CONSTRAINT IF EXISTS viruses_disguise_kind_check;
ALTER TABLE viruses
  ADD CONSTRAINT viruses_disguise_kind_check
  CHECK (
    disguise_kind IS NULL
    OR disguise_kind IN ('card', 'data', 'card_and_data', 'pack', 'component', 'special')
  );

ALTER TABLE viruses
  ADD COLUMN IF NOT EXISTS disguise_special_id UUID;

ALTER TABLE inventory_item_locks
  DROP CONSTRAINT IF EXISTS inventory_item_locks_item_kind_check;
ALTER TABLE inventory_item_locks
  ADD CONSTRAINT inventory_item_locks_item_kind_check
  CHECK (item_kind IN ('data', 'card', 'virus', 'pack', 'component', 'special'));

ALTER TABLE market_object_listings
  DROP CONSTRAINT IF EXISTS market_object_listings_object_kind_check;
ALTER TABLE market_object_listings
  ADD CONSTRAINT market_object_listings_object_kind_check
  CHECK (object_kind IN ('pack', 'component', 'special'));

ALTER TABLE mail_messages
  ADD COLUMN IF NOT EXISTS special_id UUID;

CREATE TABLE IF NOT EXISTS inventory_specials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  special_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'held'
    CHECK (status IN ('held', 'listed', 'in_mail', 'camouflaging', 'consumed', 'showcased')),
  listing_id UUID,
  reserved_virus_id UUID REFERENCES viruses(id) ON DELETE SET NULL,
  infection_active BOOLEAN NOT NULL DEFAULT FALSE,
  infection_virus_id UUID REFERENCES viruses(id) ON DELETE SET NULL,
  infection_creator_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
  infection_camouflager_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
  infection_virus_type TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS inventory_specials_owner_idx
  ON inventory_specials (account_id, status);

CREATE TABLE IF NOT EXISTS amarket_daily_specials (
  game_day DATE NOT NULL,
  sku TEXT NOT NULL,
  stock INT NOT NULL CHECK (stock >= 0),
  remaining INT NOT NULL CHECK (remaining >= 0),
  PRIMARY KEY (game_day, sku),
  CHECK (remaining <= stock)
);

CREATE TABLE IF NOT EXISTS userfaces_showcase (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  item_kind TEXT NOT NULL
    CHECK (item_kind IN ('data', 'card', 'virus', 'pack', 'component', 'special')),
  item_key TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, item_kind, item_key)
);

CREATE INDEX IF NOT EXISTS userfaces_showcase_account_idx
  ON userfaces_showcase (account_id, created_at DESC);

CREATE TABLE IF NOT EXISTS userfaces_showcase_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  showcase_id UUID REFERENCES userfaces_showcase(id) ON DELETE SET NULL,
  item_kind TEXT NOT NULL,
  item_name TEXT NOT NULL,
  item_image TEXT,
  item_rarity TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS userfaces_showcase_posts_created_idx
  ON userfaces_showcase_posts (created_at DESC);

CREATE TABLE IF NOT EXISTS userfaces_showcase_hearts (
  post_id UUID NOT NULL REFERENCES userfaces_showcase_posts(id) ON DELETE CASCADE,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, account_id)
);

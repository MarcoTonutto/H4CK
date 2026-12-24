-- New camouflage infects a data group or a card group. The virus is consumed.
-- Viruses already camouflaged or already camouflaging keep the old rule.

ALTER TABLE viruses
  ADD COLUMN IF NOT EXISTS camouflage_object_rule BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE data_packets
  ADD COLUMN IF NOT EXISTS infection_active BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE data_packets
  ADD COLUMN IF NOT EXISTS infection_virus_id UUID REFERENCES viruses(id) ON DELETE SET NULL;

ALTER TABLE data_packets
  ADD COLUMN IF NOT EXISTS infection_creator_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL;

ALTER TABLE data_packets
  ADD COLUMN IF NOT EXISTS infection_camouflager_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL;

ALTER TABLE data_packets
  ADD COLUMN IF NOT EXISTS infection_virus_type TEXT;

ALTER TABLE data_packets
  DROP CONSTRAINT IF EXISTS data_packets_infection_virus_type_check;

ALTER TABLE data_packets
  ADD CONSTRAINT data_packets_infection_virus_type_check
  CHECK (
    infection_virus_type IS NULL
    OR infection_virus_type IN (
      'cash_siphon', 'data_siphon', 'slow_hack', 'dull_hack', 'thin_loot'
    )
  );

CREATE INDEX IF NOT EXISTS data_packets_infection_owner_idx
  ON data_packets (owner_account_id)
  WHERE infection_active = TRUE;

CREATE TABLE IF NOT EXISTS infected_card_groups (
  id                           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id                   UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  card_id                      TEXT NOT NULL,
  qty                          INT NOT NULL CHECK (qty > 0),
  virus_id                     UUID REFERENCES viruses(id) ON DELETE SET NULL,
  creator_account_id           UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  camouflager_account_id       UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  virus_type                   TEXT NOT NULL
    CHECK (virus_type IN (
      'cash_siphon', 'data_siphon', 'slow_hack', 'dull_hack', 'thin_loot'
    )),
  listing_id                   UUID,
  created_at                   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS infected_card_groups_owner_idx
  ON infected_card_groups (account_id, card_id);

ALTER TABLE mail_messages
  ADD COLUMN IF NOT EXISTS card_qty INT NOT NULL DEFAULT 0 CHECK (card_qty >= 0);

UPDATE mail_messages
SET card_qty = 1
WHERE card_id IS NOT NULL AND card_qty = 0;

ALTER TABLE mail_messages
  ADD COLUMN IF NOT EXISTS infection_active BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE mail_messages
  ADD COLUMN IF NOT EXISTS infection_virus_id UUID REFERENCES viruses(id) ON DELETE SET NULL;

ALTER TABLE mail_messages
  ADD COLUMN IF NOT EXISTS infection_creator_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL;

ALTER TABLE mail_messages
  ADD COLUMN IF NOT EXISTS infection_camouflager_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL;

ALTER TABLE mail_messages
  ADD COLUMN IF NOT EXISTS infection_virus_type TEXT;

ALTER TABLE amarket_card_listings
  ADD COLUMN IF NOT EXISTS infection_active BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE amarket_card_listings
  ADD COLUMN IF NOT EXISTS infection_virus_id UUID REFERENCES viruses(id) ON DELETE SET NULL;

ALTER TABLE amarket_card_listings
  ADD COLUMN IF NOT EXISTS infection_creator_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL;

ALTER TABLE amarket_card_listings
  ADD COLUMN IF NOT EXISTS infection_camouflager_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL;

ALTER TABLE amarket_card_listings
  ADD COLUMN IF NOT EXISTS infection_virus_type TEXT;

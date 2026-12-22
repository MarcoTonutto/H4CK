-- Mail, Virus, Antivirus: inventory, infections, mail, scans.
-- Game numbers live in packages/shared (virus.ts). Newbie shield is enforced in code.

ALTER TABLE data_packets
  DROP CONSTRAINT IF EXISTS data_packets_source_check;

ALTER TABLE data_packets
  ADD CONSTRAINT data_packets_source_check
  CHECK (source IN ('steal', 'buy', 'mission', 'seed', 'mail', 'virus'));

ALTER TABLE data_packets
  ADD COLUMN IF NOT EXISTS reserved_by_virus_id UUID;

CREATE TABLE IF NOT EXISTS viruses (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_account_id      UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  owner_account_id        UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  virus_type              TEXT NOT NULL
    CHECK (virus_type IN (
      'cash_siphon', 'data_siphon', 'slow_hack', 'dull_hack', 'thin_loot'
    )),
  status                  TEXT NOT NULL
    CHECK (status IN (
      'crafting', 'ready', 'camouflaging', 'camouflaged',
      'listed_amarket', 'listed_market', 'in_mail', 'consumed'
    )),
  disguise_kind           TEXT
    CHECK (
      disguise_kind IS NULL
      OR disguise_kind IN ('card', 'data', 'card_and_data')
    ),
  disguise_card_id        TEXT,
  disguise_data_qty       INT NOT NULL DEFAULT 0 CHECK (disguise_data_qty >= 0),
  disguise_subject_kind   TEXT,
  disguise_subject_id     TEXT,
  disguise_subject_label  TEXT,
  craft_started_at        TIMESTAMPTZ,
  craft_ends_at           TIMESTAMPTZ,
  camouflage_started_at   TIMESTAMPTZ,
  camouflage_ends_at      TIMESTAMPTZ,
  camouflaged_at          TIMESTAMPTZ,
  listing_price           BIGINT,
  listing_expires_at      TIMESTAMPTZ,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS viruses_owner_idx
  ON viruses (owner_account_id, status);

CREATE INDEX IF NOT EXISTS viruses_creator_idx
  ON viruses (creator_account_id, virus_type);

CREATE INDEX IF NOT EXISTS viruses_craft_due_idx
  ON viruses (craft_ends_at)
  WHERE status = 'crafting';

CREATE INDEX IF NOT EXISTS viruses_camouflage_due_idx
  ON viruses (camouflage_ends_at)
  WHERE status = 'camouflaging';

CREATE TABLE IF NOT EXISTS virus_infections (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  virus_id             UUID REFERENCES viruses(id) ON DELETE SET NULL,
  creator_account_id   UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  victim_account_id    UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  virus_type           TEXT NOT NULL
    CHECK (virus_type IN (
      'cash_siphon', 'data_siphon', 'slow_hack', 'dull_hack', 'thin_loot'
    )),
  infected_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_daily_game_day  DATE,
  removed_at           TIMESTAMPTZ,
  active               BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE UNIQUE INDEX IF NOT EXISTS virus_infections_one_per_creator_type_uidx
  ON virus_infections (victim_account_id, creator_account_id, virus_type)
  WHERE active = TRUE;

CREATE INDEX IF NOT EXISTS virus_infections_victim_active_idx
  ON virus_infections (victim_account_id)
  WHERE active = TRUE;

CREATE TABLE IF NOT EXISTS mail_messages (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  from_account_id    UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  to_account_id      UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  body               TEXT NOT NULL DEFAULT '',
  money_amount       BIGINT NOT NULL DEFAULT 0 CHECK (money_amount >= 0),
  data_qty           INT NOT NULL DEFAULT 0 CHECK (data_qty >= 0),
  data_subject_kind  TEXT,
  data_subject_id    TEXT,
  data_subject_label TEXT,
  card_id            TEXT,
  virus_id           UUID REFERENCES viruses(id) ON DELETE SET NULL,
  virus_camouflaged  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at            TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS mail_messages_to_idx
  ON mail_messages (to_account_id, created_at DESC);

CREATE INDEX IF NOT EXISTS mail_messages_from_idx
  ON mail_messages (from_account_id, created_at DESC);

CREATE TABLE IF NOT EXISTS antivirus_scans (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id             UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  started_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at                TIMESTAMPTZ NOT NULL,
  status                 TEXT NOT NULL DEFAULT 'running'
    CHECK (status IN ('running', 'done')),
  virus_count_at_start   INT NOT NULL DEFAULT 0 CHECK (virus_count_at_start >= 0),
  paid_price             BIGINT NOT NULL CHECK (paid_price >= 0),
  findings_json          JSONB
);

CREATE UNIQUE INDEX IF NOT EXISTS antivirus_scans_one_running_uidx
  ON antivirus_scans (account_id)
  WHERE status = 'running';

CREATE TABLE IF NOT EXISTS gambero_mail_mission (
  account_id     UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  mail_installed BOOLEAN NOT NULL DEFAULT FALSE,
  card_sent      BOOLEAN NOT NULL DEFAULT FALSE,
  started_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at   TIMESTAMPTZ
);

ALTER TABLE os_notifications
  DROP CONSTRAINT IF EXISTS os_notifications_kind_check;

ALTER TABLE os_notifications
  ADD CONSTRAINT os_notifications_kind_check
  CHECK (kind IN (
    'hack_complete',
    'salary',
    'money_move',
    'chat_message',
    'police_lock',
    'system',
    'spy_probe',
    'hidden_port_probe',
    'company_sabotage',
    'company_income_reduced',
    'company_cash_negative',
    'company_cash_negative_warning',
    'company_auto_closed',
    'nation_services_blocked',
    'counter_hack_active',
    'syndicate_invite',
    'syndicate_kick',
    'syndicate_dissolve',
    'syndicate_succession',
    'syndicate_group_attack',
    'syndicate_chat_message',
    'company_chat_message',
    'syndicate_join_request',
    'syndicate_join_accepted',
    'syndicate_join_rejected',
    'admin_warning',
    'amarket_card',
    'amarket_pack',
    'mail_message'
  ));

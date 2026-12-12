-- Syndicate Coordinator: roster, vault, data inventory, upgrades,
-- group attacks, and group chat. Numbers live in packages/shared/syndicate.ts.

ALTER TABLE player_state
  ADD COLUMN IF NOT EXISTS syndicate_leave_cooldown_until TIMESTAMPTZ;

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
    'syndicate_group_attack'
  ));

CREATE TABLE IF NOT EXISTS syndicates (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                  TEXT NOT NULL,
  name_lower            TEXT NOT NULL,
  leader_account_id     UUID NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  vice_account_id       UUID REFERENCES accounts(id) ON DELETE SET NULL,
  vault_money           BIGINT NOT NULL DEFAULT 0 CHECK (vault_money >= 0),
  vault_loot_share_pct  INT NOT NULL DEFAULT 0
    CHECK (vault_loot_share_pct IN (0, 25, 50)),
  status                TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'dissolved')),
  leader_last_seen_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  dissolved_at          TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS syndicates_active_name_lower_uidx
  ON syndicates (name_lower)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS syndicates_leader_idx
  ON syndicates (leader_account_id)
  WHERE status = 'active';

CREATE TABLE IF NOT EXISTS syndicate_members (
  syndicate_id   UUID NOT NULL REFERENCES syndicates(id) ON DELETE CASCADE,
  account_id     UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  role           TEXT NOT NULL CHECK (role IN ('leader', 'vice', 'member')),
  joined_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (syndicate_id, account_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS syndicate_members_one_active_uidx
  ON syndicate_members (account_id);

CREATE INDEX IF NOT EXISTS syndicate_members_syndicate_idx
  ON syndicate_members (syndicate_id, joined_at ASC);

CREATE TABLE IF NOT EXISTS syndicate_invites (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  syndicate_id         UUID NOT NULL REFERENCES syndicates(id) ON DELETE CASCADE,
  invitee_account_id   UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  invited_by_account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  status               TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'revoked', 'expired')),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at           TIMESTAMPTZ NOT NULL,
  resolved_at          TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS syndicate_invites_pending_uidx
  ON syndicate_invites (syndicate_id, invitee_account_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS syndicate_invites_invitee_pending_idx
  ON syndicate_invites (invitee_account_id, expires_at)
  WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS syndicate_ledger (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  syndicate_id  UUID NOT NULL REFERENCES syndicates(id) ON DELETE CASCADE,
  account_id    UUID REFERENCES accounts(id) ON DELETE SET NULL,
  amount        BIGINT NOT NULL,
  balance_after BIGINT NOT NULL CHECK (balance_after >= 0),
  kind          TEXT NOT NULL,
  memo          TEXT NOT NULL DEFAULT '',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS syndicate_ledger_syndicate_created_idx
  ON syndicate_ledger (syndicate_id, created_at DESC);

CREATE TABLE IF NOT EXISTS syndicate_data_inventory (
  syndicate_id   UUID NOT NULL REFERENCES syndicates(id) ON DELETE CASCADE,
  subject_kind   TEXT NOT NULL
    CHECK (subject_kind IN ('npc', 'player', 'company', 'state')),
  subject_id     TEXT NOT NULL,
  subject_label  TEXT NOT NULL,
  qty            INT NOT NULL CHECK (qty >= 0),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (syndicate_id, subject_kind, subject_id)
);

CREATE TABLE IF NOT EXISTS syndicate_upgrades (
  syndicate_id  UUID NOT NULL REFERENCES syndicates(id) ON DELETE CASCADE,
  upgrade_id    TEXT NOT NULL,
  level         INT NOT NULL DEFAULT 0
    CHECK (level >= 0 AND level <= 10),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (syndicate_id, upgrade_id)
);

CREATE TABLE IF NOT EXISTS syndicate_group_attacks (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  syndicate_id            UUID NOT NULL REFERENCES syndicates(id) ON DELETE CASCADE,
  created_by_account_id   UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  target_kind             TEXT NOT NULL CHECK (target_kind IN ('company', 'state')),
  target_id               TEXT NOT NULL,
  target_label            TEXT NOT NULL,
  hack_type               TEXT NOT NULL,
  status                  TEXT NOT NULL DEFAULT 'recruiting'
    CHECK (status IN (
      'recruiting',
      'preparing',
      'running',
      'succeeded',
      'failed',
      'cancelled'
    )),
  -- Capacity values come from shared (provisional starters: 3 company / 5 nation).
  slot_capacity           INT NOT NULL CHECK (slot_capacity >= 1 AND slot_capacity <= 20),
  snapshot_power          DOUBLE PRECISION,
  snapshot_speed          DOUBLE PRECISION,
  snapshot_success_chance DOUBLE PRECISION,
  snapshot_duration_min   INT,
  prep_started_at         TIMESTAMPTZ,
  prep_ends_at            TIMESTAMPTZ,
  started_at              TIMESTAMPTZ,
  ends_at                 TIMESTAMPTZ,
  settled_at              TIMESTAMPTZ,
  money_take              BIGINT,
  vault_share_pct         INT CHECK (vault_share_pct IS NULL OR vault_share_pct IN (0, 25, 50)),
  data_qty                INT,
  cancel_reason           TEXT,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS syndicate_group_attacks_active_idx
  ON syndicate_group_attacks (syndicate_id, status)
  WHERE status IN ('recruiting', 'preparing', 'running');

CREATE UNIQUE INDEX IF NOT EXISTS syndicate_group_attacks_one_target_uidx
  ON syndicate_group_attacks (syndicate_id, target_kind, target_id)
  WHERE status IN ('recruiting', 'preparing', 'running');

CREATE TABLE IF NOT EXISTS syndicate_group_attack_slots (
  attack_id     UUID NOT NULL REFERENCES syndicate_group_attacks(id) ON DELETE CASCADE,
  account_id    UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  slot_index    INT NOT NULL CHECK (slot_index >= 0),
  power         DOUBLE PRECISION NOT NULL,
  speed         DOUBLE PRECISION NOT NULL,
  joined_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (attack_id, account_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS syndicate_group_attack_slots_index_uidx
  ON syndicate_group_attack_slots (attack_id, slot_index);

-- One open group attack per account is enforced in app code (join on status).
CREATE INDEX IF NOT EXISTS syndicate_group_attack_slots_account_idx
  ON syndicate_group_attack_slots (account_id);

CREATE TABLE IF NOT EXISTS syndicate_chat_messages (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  syndicate_id  UUID NOT NULL REFERENCES syndicates(id) ON DELETE CASCADE,
  sender_id     UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  body          TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS syndicate_chat_messages_syndicate_created_idx
  ON syndicate_chat_messages (syndicate_id, created_at DESC);

CREATE TABLE IF NOT EXISTS syndicate_chat_mutes (
  syndicate_id       UUID NOT NULL REFERENCES syndicates(id) ON DELETE CASCADE,
  muted_account_id   UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  muted_by_account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  muted_until        TIMESTAMPTZ NOT NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (syndicate_id, muted_account_id)
);

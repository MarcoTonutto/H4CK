-- Future Hackers / H4CK — cumulative alpha schema (fresh installs via migrate 001–114)
-- Hidden account id = accounts.id (UUID). Public identity = UserFaces nick (UNIQUE).
-- Human-readable shape only; runtime applies numbered migrations in migrate.ts.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS accounts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email           TEXT,
  password_hash   TEXT NOT NULL,
  -- OAuth hooks (Google / Apple) — unused in email/password stub
  google_sub      TEXT UNIQUE,
  apple_sub       TEXT UNIQUE,
  -- Admin role: set only via CLI (npm run admin:grant / admin:revoke)
  is_admin        BOOLEAN NOT NULL DEFAULT FALSE,
  -- When set, login and play are refused; sessions are cleared on block
  blocked_at      TIMESTAMPTZ,
  -- Non-player mailbox identities (Gambero). Not counted as players.
  is_npc          BOOLEAN NOT NULL DEFAULT FALSE,
  -- Labeled player bot. Public name ends in -bot. Admin-only flag.
  is_bot          BOOLEAN NOT NULL DEFAULT FALSE,
  -- Set together when the player accepts Terms and Privacy at registration
  terms_accepted_at TIMESTAMPTZ,
  terms_version   TEXT,
  privacy_version TEXT,
  alpha_welcome_dismissed_at TIMESTAMPTZ,
  -- Set when first-run OS setup finished (UserFaces profile created with the account)
  os_first_install_completed_at TIMESTAMPTZ,
  -- Set when the account is closed and personal data is wiped
  anonymized_at   TIMESTAMPTZ,
  email_confirmation_state TEXT NOT NULL DEFAULT 'internal'
    CHECK (email_confirmation_state IN ('internal', 'legacy', 'pending', 'confirmed')),
  email_confirmed_at TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS account_email_tokens (
  token_hash  TEXT PRIMARY KEY,
  account_id  UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  purpose     TEXT NOT NULL CHECK (purpose IN ('email_confirmation', 'password_reset')),
  email       TEXT NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS account_email_tokens_account_idx
  ON account_email_tokens (account_id, purpose);

CREATE TABLE IF NOT EXISTS sessions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id      UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  token_hash      TEXT NOT NULL UNIQUE,
  expires_at      TIMESTAMPTZ NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sessions_account_id_idx ON sessions(account_id);
CREATE INDEX IF NOT EXISTS sessions_account_created_idx
  ON sessions (account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON sessions(expires_at);

CREATE INDEX IF NOT EXISTS accounts_is_admin_idx
  ON accounts (is_admin)
  WHERE is_admin = TRUE;

CREATE UNIQUE INDEX IF NOT EXISTS accounts_email_uidx
  ON accounts (email)
  WHERE email IS NOT NULL;

CREATE INDEX IF NOT EXISTS accounts_blocked_at_idx
  ON accounts (blocked_at)
  WHERE blocked_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS accounts_is_npc_idx
  ON accounts (is_npc)
  WHERE is_npc = TRUE;

CREATE INDEX IF NOT EXISTS accounts_is_bot_idx
  ON accounts (is_bot)
  WHERE is_bot = TRUE;

CREATE INDEX IF NOT EXISTS accounts_created_idx
  ON accounts (created_at DESC);

CREATE INDEX IF NOT EXISTS accounts_anonymized_at_idx
  ON accounts (anonymized_at)
  WHERE anonymized_at IS NOT NULL;

ALTER TABLE accounts
  DROP CONSTRAINT IF EXISTS accounts_terms_acceptance_pair;
ALTER TABLE accounts
  ADD CONSTRAINT accounts_terms_acceptance_pair CHECK (
    (
      terms_accepted_at IS NULL
      AND terms_version IS NULL
      AND privacy_version IS NULL
    )
    OR (
      terms_accepted_at IS NOT NULL
      AND terms_version IS NOT NULL
      AND privacy_version IS NOT NULL
      AND char_length(terms_version) BETWEEN 1 AND 32
      AND char_length(privacy_version) BETWEEN 1 AND 32
    )
  );

-- Admin action audit (who, what, when). Actor may be null for CLI grants.
CREATE TABLE IF NOT EXISTS admin_audit_log (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_account_id   UUID REFERENCES accounts(id) ON DELETE SET NULL,
  actor_label        TEXT NOT NULL DEFAULT 'cli',
  action             TEXT NOT NULL,
  target_account_id  UUID REFERENCES accounts(id) ON DELETE SET NULL,
  target_nick        TEXT,
  detail             JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT admin_audit_log_action_nonempty CHECK (char_length(action) BETWEEN 1 AND 64)
);

CREATE INDEX IF NOT EXISTS admin_audit_log_created_idx
  ON admin_audit_log (created_at DESC);

CREATE INDEX IF NOT EXISTS admin_audit_log_actor_idx
  ON admin_audit_log (actor_account_id, created_at DESC);

CREATE INDEX IF NOT EXISTS admin_audit_log_target_idx
  ON admin_audit_log (target_account_id, created_at DESC);

-- One-time admin-issued invite codes (plaintext never stored).
CREATE TABLE IF NOT EXISTS invite_codes (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code_hash              TEXT NOT NULL UNIQUE,
  code_prefix            TEXT NOT NULL,
  created_by_account_id  UUID REFERENCES accounts(id) ON DELETE SET NULL,
  created_by_label       TEXT NOT NULL DEFAULT 'cli',
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at             TIMESTAMPTZ,
  used_at                TIMESTAMPTZ,
  used_by_account_id     UUID REFERENCES accounts(id) ON DELETE SET NULL,
  CONSTRAINT invite_codes_prefix_len CHECK (
    char_length(code_prefix) BETWEEN 4 AND 16
  ),
  CONSTRAINT invite_codes_hash_len CHECK (char_length(code_hash) = 64),
  CONSTRAINT invite_codes_used_consistent CHECK (
    (used_at IS NULL AND used_by_account_id IS NULL)
    OR used_at IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS invite_codes_created_idx
  ON invite_codes (created_at DESC);

CREATE INDEX IF NOT EXISTS invite_codes_unused_idx
  ON invite_codes (created_at DESC)
  WHERE used_at IS NULL AND revoked_at IS NULL;

-- Core player economy
CREATE TABLE IF NOT EXISTS player_state (
  account_id      UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  money           BIGINT NOT NULL DEFAULT 0 CHECK (money >= 0),
  fame            BIGINT NOT NULL DEFAULT 0 CHECK (fame >= 0),
  tracking        REAL NOT NULL DEFAULT 0 CHECK (tracking >= 0 AND tracking <= 1),
  tracking_updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  memory_cap      INT NOT NULL DEFAULT 100,
  memory_used     INT NOT NULL DEFAULT 0 CHECK (memory_used >= 0),
  has_server      BOOLEAN NOT NULL DEFAULT FALSE,
  memory_level    INT NOT NULL DEFAULT 0 CHECK (memory_level >= 0),
  power_level     INT NOT NULL DEFAULT 0 CHECK (power_level >= 0),
  speed_level     INT NOT NULL DEFAULT 0 CHECK (speed_level >= 0),
  security_level  INT NOT NULL DEFAULT 0 CHECK (security_level >= 0),
  -- Data Yield: widens personal steal qty (0…20). Crawlers use their own level.
  loot_level      INT NOT NULL DEFAULT 0
    CHECK (loot_level >= 0 AND loot_level <= 20),
  -- Newbie PvP shield: once any exit condition fires, stays ended
  newbie_shield_ended BOOLEAN NOT NULL DEFAULT FALSE,
  police_lock_until TIMESTAMPTZ,
  active_job_id   TEXT,
  -- Parallel Threads: 0 = 1 manual hack; each level adds one concurrent slot
  parallel_threads_level INT NOT NULL DEFAULT 0
    CHECK (parallel_threads_level >= 0),
  -- Dead Drop Donut: permanent Interception mitigations (keep after uninstall)
  dead_drop_quiet_keys_level INT NOT NULL DEFAULT 0
    CHECK (dead_drop_quiet_keys_level >= 0 AND dead_drop_quiet_keys_level <= 5),
  dead_drop_bot_blanket_level INT NOT NULL DEFAULT 0
    CHECK (dead_drop_bot_blanket_level >= 0 AND dead_drop_bot_blanket_level <= 5),
  dead_drop_quick_cool_level INT NOT NULL DEFAULT 0
    CHECK (dead_drop_quick_cool_level >= 0 AND dead_drop_quick_cool_level <= 5),
  dead_drop_soft_restart_level INT NOT NULL DEFAULT 0
    CHECK (
      dead_drop_soft_restart_level >= 0
      AND dead_drop_soft_restart_level <= 5
    ),
  last_salary_game_day DATE,
  last_login_game_day DATE,
  salary_absence_days INT NOT NULL DEFAULT 0
    CHECK (salary_absence_days >= 0 AND salary_absence_days <= 30),
  last_backup_at  TIMESTAMPTZ,
  home_layout     JSONB,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS player_state_money_idx
  ON player_state (money DESC);

CREATE TABLE IF NOT EXISTS money_ledger (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id      UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  amount          BIGINT NOT NULL,
  balance_after   BIGINT NOT NULL CHECK (balance_after >= 0),
  kind            TEXT NOT NULL,
  memo            TEXT NOT NULL DEFAULT '',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS money_ledger_account_created_idx
  ON money_ledger (account_id, created_at DESC);

CREATE TABLE IF NOT EXISTS world_state (
  key             TEXT PRIMARY KEY,
  value           TEXT NOT NULL,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Store installs (UserFaces preinstalled; GlobalNews23 free via Store; Store is system / always on home)
CREATE TABLE IF NOT EXISTS installed_apps (
  account_id   UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  app_id       TEXT NOT NULL,
  installed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_price   INT NOT NULL DEFAULT 0 CHECK (paid_price >= 0),
  PRIMARY KEY (account_id, app_id)
);

CREATE INDEX IF NOT EXISTS installed_apps_account_idx
  ON installed_apps (account_id);

-- ServerHub Backup snapshots (protect data held at snapshot time)
CREATE TABLE IF NOT EXISTS data_backups (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id            UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  memory_used_snapshot  INT NOT NULL CHECK (memory_used_snapshot >= 0),
  paid_price            INT NOT NULL CHECK (paid_price >= 0),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS data_backups_account_created_idx
  ON data_backups (account_id, created_at DESC);

-- UserFaces: public nick + profile (1:1 with account in alpha)
CREATE TABLE IF NOT EXISTS userfaces_profiles (
  account_id   UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  nick         TEXT NOT NULL,
  nick_lower   TEXT NOT NULL,
  bio          TEXT NOT NULL DEFAULT '',
  avatar_id    TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT userfaces_nick_format CHECK (
    char_length(nick) BETWEEN 3 AND 24
    AND (
      nick ~ '^[A-Za-z0-9_]+$'
      OR nick ~ '^[A-Za-z0-9_]+-bot$'
    )
  ),
  CONSTRAINT userfaces_bio_len CHECK (char_length(bio) <= 160),
  CONSTRAINT userfaces_avatar_id_format CHECK (
    avatar_id IS NULL
    OR avatar_id ~ '^(collectible|classic|hacker|office)-[0-9]{2}$'
    OR avatar_id ~ '^mixed-(0[1-9]|1[01])$'
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS userfaces_profiles_nick_lower_uidx
  ON userfaces_profiles (nick_lower);

-- Spy unlocks: observer ↔ target with snapshot values (refresh by re-spying).
-- company/state kinds reserved for a later pass.
CREATE TABLE IF NOT EXISTS profile_intel_unlocks (
  observer_account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  target_kind         TEXT NOT NULL,
  target_id           TEXT NOT NULL,
  unlocked_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  money               BIGINT,
  has_server          BOOLEAN,
  memory_level        INT,
  power_level         INT,
  speed_level         INT,
  security_level      INT,
  loot_level          INT,
  agent_count         INT,
  data_qty            INT,
  snapped_at          TIMESTAMPTZ,
  PRIMARY KEY (observer_account_id, target_kind, target_id),
  CONSTRAINT profile_intel_unlocks_kind_chk CHECK (
    target_kind IN ('player', 'npc', 'company', 'state')
  )
);

CREATE INDEX IF NOT EXISTS profile_intel_unlocks_target_idx
  ON profile_intel_unlocks (target_kind, target_id);

CREATE TABLE IF NOT EXISTS chat_conversations (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS chat_participants (
  conversation_id UUID NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
  account_id      UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  joined_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, account_id)
);

CREATE INDEX IF NOT EXISTS chat_participants_account_idx
  ON chat_participants (account_id);

CREATE TABLE IF NOT EXISTS chat_messages (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id  UUID NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
  sender_id        UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  body             TEXT NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chat_messages_body_len CHECK (
    char_length(body) BETWEEN 1 AND 500
  )
);

CREATE INDEX IF NOT EXISTS chat_messages_conversation_created_idx
  ON chat_messages (conversation_id, created_at DESC);

CREATE INDEX IF NOT EXISTS chat_messages_created_idx
  ON chat_messages (created_at DESC);

CREATE TABLE IF NOT EXISTS userfaces_mutes (
  account_id        UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  muted_account_id  UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, muted_account_id),
  CONSTRAINT userfaces_mutes_no_self CHECK (account_id <> muted_account_id)
);

CREATE TABLE IF NOT EXISTS userfaces_blocks (
  account_id          UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  blocked_account_id  UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, blocked_account_id),
  CONSTRAINT userfaces_blocks_no_self CHECK (account_id <> blocked_account_id)
);

CREATE TABLE IF NOT EXISTS userfaces_reports (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id      UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  reported_id      UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  reason           TEXT NOT NULL,
  note             TEXT NOT NULL DEFAULT '',
  message_id       UUID REFERENCES chat_messages(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  status           TEXT NOT NULL DEFAULT 'pending',
  source           TEXT NOT NULL DEFAULT 'userfaces',
  snapshot_body    TEXT NOT NULL DEFAULT '',
  snapshot_nick    TEXT NOT NULL DEFAULT '',
  source_message_id UUID,
  resolved_at      TIMESTAMPTZ,
  resolved_by      UUID REFERENCES accounts(id) ON DELETE SET NULL,
  resolution_note  TEXT NOT NULL DEFAULT '',
  CONSTRAINT userfaces_reports_no_self CHECK (reporter_id <> reported_id),
  CONSTRAINT userfaces_reports_reason CHECK (
    reason IN ('spam', 'harassment', 'scam', 'other')
  ),
  CONSTRAINT userfaces_reports_note_len CHECK (char_length(note) <= 500),
  CONSTRAINT userfaces_reports_status_check CHECK (
    status IN ('pending', 'ignored', 'warned', 'muted', 'blocked')
  ),
  CONSTRAINT userfaces_reports_source_check CHECK (
    source IN ('userfaces', 'direct_message', 'syndicate_chat')
  ),
  CONSTRAINT userfaces_reports_snapshot_body_len CHECK (
    char_length(snapshot_body) <= 500
  ),
  CONSTRAINT userfaces_reports_snapshot_nick_len CHECK (
    char_length(snapshot_nick) <= 24
  ),
  CONSTRAINT userfaces_reports_resolution_note_len CHECK (
    char_length(resolution_note) <= 500
  )
);

-- One-way friends (direct add like mute/block; no request/accept).
CREATE TABLE IF NOT EXISTS userfaces_friends (
  account_id    UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  subject_kind  TEXT NOT NULL,
  subject_id    TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, subject_kind, subject_id),
  CONSTRAINT userfaces_friends_kind CHECK (subject_kind IN ('player', 'npc'))
);

CREATE INDEX IF NOT EXISTS userfaces_friends_account_idx
  ON userfaces_friends (account_id, created_at DESC);

-- Private attack-target list (owner-only; no notifications / hack side effects).
CREATE TABLE IF NOT EXISTS userfaces_attack_targets (
  account_id    UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  subject_kind  TEXT NOT NULL,
  subject_id    TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, subject_kind, subject_id),
  CONSTRAINT userfaces_attack_targets_kind CHECK (subject_kind IN ('player', 'npc'))
);

CREATE INDEX IF NOT EXISTS userfaces_attack_targets_account_idx
  ON userfaces_attack_targets (account_id, created_at DESC);

CREATE INDEX IF NOT EXISTS userfaces_reports_created_idx
  ON userfaces_reports (created_at DESC);
CREATE INDEX IF NOT EXISTS userfaces_reports_status_created_idx
  ON userfaces_reports (status, created_at DESC);
CREATE INDEX IF NOT EXISTS userfaces_reports_reported_idx
  ON userfaces_reports (reported_id, created_at DESC);
CREATE INDEX IF NOT EXISTS userfaces_reports_reporter_idx
  ON userfaces_reports (reporter_id, created_at DESC);

CREATE TABLE IF NOT EXISTS account_moderation (
  account_id     UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  muted_until    TIMESTAMPTZ,
  mute_reason    TEXT NOT NULL DEFAULT '',
  warn_count     INTEGER NOT NULL DEFAULT 0 CHECK (warn_count >= 0),
  last_warned_at TIMESTAMPTZ,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT account_moderation_mute_reason_len CHECK (char_length(mute_reason) <= 500)
);

CREATE INDEX IF NOT EXISTS account_moderation_muted_until_idx
  ON account_moderation (muted_until)
  WHERE muted_until IS NOT NULL;

-- H4CK: seeded world targets + persistent data packets + hack jobs
CREATE TABLE IF NOT EXISTS world_targets (
  id              TEXT PRIMARY KEY,
  kind            TEXT NOT NULL CHECK (kind IN ('npc', 'company', 'state')),
  label           TEXT NOT NULL,
  difficulty      REAL NOT NULL DEFAULT 0.3
    CHECK (difficulty >= 0 AND difficulty <= 1),
  data_stock      INT NOT NULL DEFAULT 5 CHECK (data_stock > 0),
  money           BIGINT NOT NULL DEFAULT 2000 CHECK (money >= 0),
  security        REAL NOT NULL DEFAULT 0.2
    CHECK (security >= 0 AND security <= 1),
  -- Absolute Sec for duration/success formulas
  -- (NPC absolute; company 100+prod; state 250×power from live nation relations)
  sec_rating      INT NOT NULL DEFAULT 1 CHECK (sec_rating >= 1),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS data_packets (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_account_id        UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  subject_kind            TEXT NOT NULL
    CHECK (subject_kind IN ('npc', 'player', 'company', 'state')),
  subject_id              TEXT NOT NULL,
  subject_label           TEXT NOT NULL,
  qty                     INT NOT NULL CHECK (qty > 0),
  source                  TEXT NOT NULL
    CHECK (source IN ('steal', 'buy', 'mission', 'seed', 'mail', 'virus')),
  usable_for_scam_sale    BOOLEAN NOT NULL DEFAULT TRUE,
  still_occupies_memory   BOOLEAN NOT NULL DEFAULT TRUE,
  backed_up               BOOLEAN NOT NULL DEFAULT FALSE,
  -- FK to hack_jobs added after that table exists (see below).
  reserved_by_job_id      UUID,
  reserved_by_virus_id    UUID,
  obtained_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  mission_id              TEXT,
  infection_active        BOOLEAN NOT NULL DEFAULT FALSE,
  infection_virus_id      UUID,
  infection_creator_account_id UUID,
  infection_camouflager_account_id UUID,
  infection_virus_type    TEXT,
  showcased               BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS data_packets_owner_idx
  ON data_packets (owner_account_id, obtained_at DESC);

CREATE INDEX IF NOT EXISTS data_packets_owner_subject_idx
  ON data_packets (owner_account_id, subject_kind, subject_id);

-- Foreign copies of player data: look up holders quickly (B.I.T.C.H.)
CREATE INDEX IF NOT EXISTS data_packets_subject_player_idx
  ON data_packets (subject_id, owner_account_id)
  WHERE subject_kind = 'player' AND still_occupies_memory = TRUE;

-- AI Agents owned bots (must exist before hack_jobs.agent_id FK)
CREATE TABLE IF NOT EXISTS ai_agents (
  id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id                  UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  slot_index                  INT NOT NULL
    CHECK (slot_index >= 1 AND slot_index <= 10),
  status                      TEXT NOT NULL DEFAULT 'idle'
    CHECK (status IN ('idle', 'active')),
  action                      TEXT
    CHECK (action IS NULL OR action IN ('steal', 'scam', 'disinfo')),
  risk_band                   TEXT
    CHECK (risk_band IS NULL OR risk_band IN ('easy', 'mid', 'hard')),
  duration_days               INT
    CHECK (duration_days IS NULL OR (duration_days >= 1 AND duration_days <= 30)),
  prepaid_cost                BIGINT
    CHECK (prepaid_cost IS NULL OR prepaid_cost >= 0),
  run_started_at              TIMESTAMPTZ,
  run_ends_at                 TIMESTAMPTZ,
  pending_scam_target_kind    TEXT
    CHECK (
      pending_scam_target_kind IS NULL
      OR pending_scam_target_kind IN ('npc', 'player', 'company', 'state')
    ),
  pending_scam_target_id      TEXT,
  pending_scam_target_label   TEXT,
  stop_reason                 TEXT,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
  disinfo_nation_id           TEXT,
  disinfo_sector_id           TEXT,
  disinfo_direction           TEXT
    CHECK (
      disinfo_direction IS NULL
      OR disinfo_direction IN ('up', 'down')
    ),
  notifications_enabled       BOOLEAN NOT NULL DEFAULT false,
  -- Per-crawler Data Yield (1…20). Does not read ServerHub loot_level.
  data_yield_level            INT NOT NULL DEFAULT 1
    CHECK (data_yield_level >= 1 AND data_yield_level <= 20),
  UNIQUE (account_id, slot_index)
);

CREATE INDEX IF NOT EXISTS ai_agents_account_idx
  ON ai_agents (account_id, slot_index);

CREATE INDEX IF NOT EXISTS ai_agents_active_ends_idx
  ON ai_agents (run_ends_at)
  WHERE status = 'active';

-- AIHelpers owned helpers (must exist before hack_jobs.helper_id FK)
CREATE TABLE IF NOT EXISTS ai_helpers (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id          UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  slot_index          INT NOT NULL
    CHECK (slot_index >= 1 AND slot_index <= 10),
  status              TEXT NOT NULL DEFAULT 'idle'
    CHECK (status IN ('idle', 'active')),
  hack_type           TEXT
    CHECK (
      hack_type IS NULL
      OR hack_type IN (
        'steal_data',
        'scam',
        'spy',
        'sabotage',
        'counter_hack',
        'disinfo',
        'block_services',
        'electoral_interference'
      )
    ),
  target_kind         TEXT
    CHECK (
      target_kind IS NULL
      OR target_kind IN ('npc', 'player', 'company', 'state')
    ),
  target_id           TEXT,
  target_label        TEXT,
  packet_qty          INT
    CHECK (packet_qty IS NULL OR packet_qty >= 1),
  disinfo_sector_id   TEXT,
  disinfo_direction   TEXT
    CHECK (
      disinfo_direction IS NULL
      OR disinfo_direction IN ('up', 'down')
    ),
  duration_days       INT
    CHECK (
      duration_days IS NULL
      OR (duration_days >= 1 AND duration_days <= 30)
    ),
  prepaid_cost        BIGINT
    CHECK (prepaid_cost IS NULL OR prepaid_cost >= 0),
  run_started_at      TIMESTAMPTZ,
  run_ends_at         TIMESTAMPTZ,
  next_attack_at      TIMESTAMPTZ,
  last_skip_reason    TEXT,
  stop_reason         TEXT,
  data_yield_level    INT NOT NULL DEFAULT 1
    CHECK (data_yield_level >= 1 AND data_yield_level <= 20),
  pause_level         INT NOT NULL DEFAULT 0
    CHECK (pause_level >= 0 AND pause_level <= 6),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, slot_index)
);

CREATE INDEX IF NOT EXISTS ai_helpers_account_idx
  ON ai_helpers (account_id, slot_index);

CREATE INDEX IF NOT EXISTS ai_helpers_active_ends_idx
  ON ai_helpers (run_ends_at)
  WHERE status = 'active';

CREATE TABLE IF NOT EXISTS hack_jobs (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  attacker_id        UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  hack_type          TEXT NOT NULL CHECK (hack_type IN ('steal_data', 'scam', 'disinfo', 'spy', 'hidden_port', 'sabotage', 'block_services', 'electoral_interference', 'counter_hack')),
  target_kind        TEXT NOT NULL
    CHECK (target_kind IN ('npc', 'player', 'company', 'state')),
  target_id          TEXT NOT NULL,
  target_label       TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'running'
    CHECK (status IN (
      'running',
      'succeeded',
      'failed',
      'cancelled_by_police',
      'cancelled'
    )),
  packet_id          UUID REFERENCES data_packets(id) ON DELETE SET NULL,
  agent_id           UUID REFERENCES ai_agents(id) ON DELETE SET NULL,
  helper_id          UUID REFERENCES ai_helpers(id) ON DELETE SET NULL,
  heat_scale         REAL NOT NULL DEFAULT 1.0
    CHECK (heat_scale > 0 AND heat_scale <= 1),
  started_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at            TIMESTAMPTZ NOT NULL,
  completed_at       TIMESTAMPTZ,
  success_chance     REAL NOT NULL DEFAULT 0.7
    CHECK (success_chance >= 0 AND success_chance <= 1),
  result_json        JSONB,
  mission_id         TEXT,
  money_cost         INT NOT NULL DEFAULT 0
    CHECK (money_cost >= 0),
  reserved_packet_qty INT NOT NULL DEFAULT 0
    CHECK (reserved_packet_qty >= 0),
  disinfo_sector_id  TEXT,
  disinfo_direction  TEXT
    CHECK (disinfo_direction IS NULL OR disinfo_direction IN ('up', 'down')),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Parallel Threads: multiple concurrent manual jobs (cap enforced in app).
-- One running job per AI agent remains unique.
-- Historical unique index hack_jobs_one_manual_running_uidx was dropped in 049.
CREATE INDEX IF NOT EXISTS hack_jobs_manual_running_idx
  ON hack_jobs (attacker_id)
  WHERE status = 'running' AND agent_id IS NULL AND helper_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS hack_jobs_one_per_agent_running_uidx
  ON hack_jobs (agent_id)
  WHERE status = 'running' AND agent_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS hack_jobs_one_per_helper_running_uidx
  ON hack_jobs (helper_id)
  WHERE status = 'running' AND helper_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS hack_jobs_helper_idx
  ON hack_jobs (helper_id)
  WHERE helper_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS hack_jobs_ends_at_running_idx
  ON hack_jobs (ends_at)
  WHERE status = 'running';

CREATE INDEX IF NOT EXISTS hack_jobs_agent_idx
  ON hack_jobs (agent_id)
  WHERE agent_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS hack_jobs_agent_history_idx
  ON hack_jobs (agent_id, completed_at DESC)
  WHERE agent_id IS NOT NULL AND status <> 'running';

CREATE INDEX IF NOT EXISTS hack_jobs_attacker_history_idx
  ON hack_jobs (attacker_id, completed_at DESC)
  WHERE status <> 'running' AND completed_at IS NOT NULL;

-- Scam/Sabotage reservation: packets carved at job start (FK after hack_jobs).
DO $$ BEGIN
  ALTER TABLE data_packets
    ADD CONSTRAINT data_packets_reserved_by_job_id_fkey
    FOREIGN KEY (reserved_by_job_id) REFERENCES hack_jobs(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS data_packets_reserved_job_idx
  ON data_packets (reserved_by_job_id)
  WHERE reserved_by_job_id IS NOT NULL;

-- Live nation × product preferences (Disinfo MVP).
CREATE TABLE IF NOT EXISTS nation_sector_prefs (
  nation_id     TEXT NOT NULL,
  sector_id     TEXT NOT NULL,
  preference    REAL NOT NULL
    CHECK (preference >= 0 AND preference <= 100),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (nation_id, sector_id)
);

CREATE INDEX IF NOT EXISTS nation_sector_prefs_sector_idx
  ON nation_sector_prefs (sector_id);

-- Live nation relations from product-taste similarity (migration 115).
CREATE TABLE IF NOT EXISTS nation_relations (
  nation_a    TEXT NOT NULL,
  nation_b    TEXT NOT NULL,
  relation    TEXT NOT NULL
    CHECK (relation IN ('ally', 'friend', 'indifferent', 'enemy')),
  similarity  REAL NOT NULL
    CHECK (similarity >= 0 AND similarity <= 1),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (nation_a, nation_b),
  CHECK (nation_a < nation_b)
);

CREATE TABLE IF NOT EXISTS nation_relation_news (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nation_a            TEXT NOT NULL,
  nation_b            TEXT NOT NULL,
  previous_relation   TEXT NOT NULL
    CHECK (previous_relation IN ('ally', 'friend', 'indifferent', 'enemy')),
  new_relation        TEXT NOT NULL
    CHECK (new_relation IN ('ally', 'friend', 'indifferent', 'enemy')),
  title               TEXT NOT NULL,
  body                TEXT NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (nation_a < nation_b)
);

CREATE INDEX IF NOT EXISTS nation_relation_news_created_idx
  ON nation_relation_news (created_at DESC);

-- OS shell notification log
CREATE TABLE IF NOT EXISTS os_notifications (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id      UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind            TEXT NOT NULL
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
      'counter_hack_active'
    )),
  title           TEXT NOT NULL,
  body            TEXT NOT NULL DEFAULT '',
  href_json       JSONB,
  meta_json       JSONB,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at         TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS os_notifications_account_created_idx
  ON os_notifications (account_id, created_at DESC);

CREATE INDEX IF NOT EXISTS os_notifications_account_unread_idx
  ON os_notifications (account_id)
  WHERE read_at IS NULL;

-- Gambero onboarding progress (system NPC seeded in migration 007;
-- interactive login is refused in application code)
CREATE TABLE IF NOT EXISTS gambero_onboarding (
  account_id          UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  step                TEXT NOT NULL DEFAULT 'work'
    CHECK (step IN (
      'work', 'server', 'hack_app', 'steal', 'market', 'scam', 'mission',
      'backup', 'police', 'final_mission', 'done'
    )),
  messages_sent       JSONB NOT NULL DEFAULT '[]'::jsonb,
  mission_target_id   TEXT,
  started_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at        TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS gambero_onboarding_step_idx
  ON gambero_onboarding (step)
  WHERE completed_at IS NULL;

-- Gambero post-onboarding daily jobs (1 per UTC game day; NPC targets)
CREATE TABLE IF NOT EXISTS gambero_daily_jobs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id        UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  game_day          DATE NOT NULL,
  template_id       TEXT NOT NULL,
  target_id         TEXT NOT NULL,
  target_label      TEXT NOT NULL,
  objective         TEXT NOT NULL
    CHECK (objective IN ('steal', 'steal_then_scam')),
  reward_money      INT NOT NULL CHECK (reward_money > 0),
  status            TEXT NOT NULL DEFAULT 'offered'
    CHECK (status IN ('offered', 'completed')),
  steal_done_at     TIMESTAMPTZ,
  scam_done_at      TIMESTAMPTZ,
  completed_at      TIMESTAMPTZ,
  reward_paid       BOOLEAN NOT NULL DEFAULT false,
  offered_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (account_id, game_day)
);

CREATE INDEX IF NOT EXISTS gambero_daily_jobs_account_status_idx
  ON gambero_daily_jobs (account_id, status);

CREATE INDEX IF NOT EXISTS gambero_daily_jobs_offered_idx
  ON gambero_daily_jobs (account_id)
  WHERE status = 'offered';

-- Missions app (090, 110): daily and weekly jobs after Gambero tutorial.
-- Secret jobs are retired; their rows and columns stay as history.
CREATE TABLE IF NOT EXISTS player_mission_state (
  account_id       UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  unlocked_at      TIMESTAMPTZ,
  next_secret_on   DATE,
  secret_seq       INT NOT NULL DEFAULT 0 CHECK (secret_seq >= 0),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS player_missions (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id         UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind               TEXT NOT NULL CHECK (kind IN ('daily', 'weekly', 'secret')),
  period_key         TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'offered'
    CHECK (status IN ('offered', 'completed', 'expired')),
  title              TEXT NOT NULL,
  brief              TEXT NOT NULL,
  reward_money       INT NOT NULL DEFAULT 0 CHECK (reward_money >= 0),
  reward_pack        TEXT CHECK (reward_pack IS NULL OR reward_pack IN ('standard', 'premium')),
  reward_data_qty    INT CHECK (reward_data_qty IS NULL OR reward_data_qty >= 0),
  weekly_mode        TEXT CHECK (weekly_mode IS NULL OR weekly_mode IN ('strong', 'multiple')),
  secret_difficulty  INT CHECK (secret_difficulty IS NULL OR secret_difficulty BETWEEN 1 AND 3),
  targets            JSONB NOT NULL DEFAULT '[]'::jsonb,
  steps              JSONB NOT NULL DEFAULT '[]'::jsonb,
  offered_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at       TIMESTAMPTZ,
  slot               INT NOT NULL DEFAULT 1 CHECK (slot >= 1),
  CONSTRAINT player_missions_period_slot_key
    UNIQUE (account_id, kind, period_key, slot)
);

CREATE INDEX IF NOT EXISTS player_missions_account_status_idx
  ON player_missions (account_id, status);

CREATE INDEX IF NOT EXISTS player_missions_offered_idx
  ON player_missions (account_id, kind)
  WHERE status = 'offered';

-- Card pack granted when every job of a day or week is done (110).
CREATE TABLE IF NOT EXISTS player_mission_bonuses (
  account_id   UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL CHECK (kind IN ('daily', 'weekly')),
  period_key   TEXT NOT NULL,
  pack         TEXT NOT NULL CHECK (pack IN ('standard', 'premium')),
  granted_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, kind, period_key)
);

-- BigBlackMarket P2P listings (packet stays with seller until sold)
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

CREATE UNIQUE INDEX IF NOT EXISTS market_listings_active_packet_uidx
  ON market_listings (packet_id)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS market_listings_active_expires_idx
  ON market_listings (expires_at)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS market_listings_seller_idx
  ON market_listings (seller_account_id, created_at DESC);

-- BigBlackMarket data bounties (buy orders; poster escrows buyer total)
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

-- BigBlackMarket virus bounties (same escrow, fee, lifetime, all-or-nothing fill)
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


-- B.I.T.C.H.: scan / prepaid continuous delete settings + daily holder snapshots
CREATE TABLE IF NOT EXISTS bitch_settings (
  account_id                    UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  scan_enabled                  BOOLEAN NOT NULL DEFAULT TRUE,
  continuous_delete_enabled     BOOLEAN NOT NULL DEFAULT FALSE,
  continuous_delete_on_at       TIMESTAMPTZ,
  continuous_delete_ends_at     TIMESTAMPTZ,
  continuous_delete_duration_hours INT
    CHECK (
      continuous_delete_duration_hours IS NULL
      OR (
        continuous_delete_duration_hours >= 1
        AND continuous_delete_duration_hours <= 168
      )
    ),
  continuous_delete_prepaid_cost BIGINT
    CHECK (
      continuous_delete_prepaid_cost IS NULL
      OR continuous_delete_prepaid_cost >= 0
    ),
  continuous_delete_upgrade_level INT NOT NULL DEFAULT 0
    CHECK (continuous_delete_upgrade_level >= 0),
  continuous_delete_session_upgrade_level INT
    CHECK (
      continuous_delete_session_upgrade_level IS NULL
      OR continuous_delete_session_upgrade_level >= 0
    ),
  last_billed_at                TIMESTAMPTZ,
  last_delete_tick_at           TIMESTAMPTZ,
  last_digest_at                TIMESTAMPTZ,
  last_digest_people            INT NOT NULL DEFAULT 0
    CHECK (last_digest_people >= 0),
  created_at                    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS bitch_settings_delete_on_idx
  ON bitch_settings (continuous_delete_enabled, continuous_delete_on_at)
  WHERE continuous_delete_enabled = TRUE;

CREATE INDEX IF NOT EXISTS bitch_settings_delete_ends_idx
  ON bitch_settings (continuous_delete_enabled, continuous_delete_ends_at)
  WHERE continuous_delete_enabled = TRUE;

CREATE INDEX IF NOT EXISTS bitch_settings_scan_on_idx
  ON bitch_settings (scan_enabled)
  WHERE scan_enabled = TRUE;

CREATE TABLE IF NOT EXISTS bitch_holder_snapshots (
  account_id   UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  day_utc      DATE NOT NULL,
  people       INT NOT NULL DEFAULT 0 CHECK (people >= 0),
  companies    INT NOT NULL DEFAULT 0 CHECK (companies >= 0),
  nations      INT NOT NULL DEFAULT 0 CHECK (nations >= 0),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, day_utc)
);

-- Entrepeniour: player-founded companies (alpha: one per account)
CREATE TABLE IF NOT EXISTS player_companies (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name             TEXT NOT NULL,
  hq_nation_id     TEXT NOT NULL,
  sector_id        TEXT NOT NULL,
  cash             BIGINT NOT NULL DEFAULT 0,
  stock_buyback_reserve BIGINT NOT NULL DEFAULT 0
    CHECK (stock_buyback_reserve >= 0),
  seats_opened_count INT NOT NULL DEFAULT 1 CHECK (seats_opened_count >= 1),
  negative_since_game_day DATE,
  negative_warning_sent BOOLEAN NOT NULL DEFAULT FALSE,
  founded_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT player_companies_name_len
    CHECK (char_length(name) >= 3 AND char_length(name) <= 40)
);

CREATE UNIQUE INDEX IF NOT EXISTS player_companies_owner_uidx
  ON player_companies (owner_account_id);

CREATE INDEX IF NOT EXISTS player_companies_nation_idx
  ON player_companies (hq_nation_id);

CREATE TABLE IF NOT EXISTS company_employees (
  company_id         UUID NOT NULL REFERENCES player_companies(id) ON DELETE CASCADE,
  account_id         UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  productivity       INT NOT NULL DEFAULT 1
    CHECK (productivity >= 1),
  last_prod_game_day DATE,
  is_founder         BOOLEAN NOT NULL DEFAULT FALSE,
  daily_salary       BIGINT NOT NULL DEFAULT 100
    CHECK (daily_salary >= 0),
  absence_days       INT NOT NULL DEFAULT 0 CHECK (absence_days >= 0),
  joined_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  chat_last_read_at  TIMESTAMPTZ,
  PRIMARY KEY (company_id, account_id)
);

-- One active company employment per account
CREATE UNIQUE INDEX IF NOT EXISTS company_employees_account_uidx
  ON company_employees (account_id);

CREATE TABLE IF NOT EXISTS company_job_applications (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id           UUID NOT NULL REFERENCES player_companies(id) ON DELETE CASCADE,
  applicant_account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  status               TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'rejected', 'cancelled')),
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS company_job_applications_pending_pair_uidx
  ON company_job_applications (company_id, applicant_account_id)
  WHERE status = 'pending';

CREATE UNIQUE INDEX IF NOT EXISTS company_job_applications_pending_applicant_uidx
  ON company_job_applications (applicant_account_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS company_job_applications_company_pending_idx
  ON company_job_applications (company_id)
  WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS company_seats (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   UUID NOT NULL REFERENCES player_companies(id) ON DELETE CASCADE,
  nation_id    TEXT NOT NULL,
  is_hq        BOOLEAN NOT NULL DEFAULT FALSE,
  opened_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT company_seats_company_nation_uidx UNIQUE (company_id, nation_id)
);

CREATE INDEX IF NOT EXISTS company_seats_company_idx
  ON company_seats (company_id);

CREATE UNIQUE INDEX IF NOT EXISTS company_seats_hq_uidx
  ON company_seats (company_id)
  WHERE is_hq = TRUE;

CREATE TABLE IF NOT EXISTS company_cash_ledger (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    UUID NOT NULL REFERENCES player_companies(id) ON DELETE CASCADE,
  amount        BIGINT NOT NULL,
  balance_after BIGINT NOT NULL,
  kind          TEXT NOT NULL,
  memo          TEXT NOT NULL DEFAULT '',
  game_day      DATE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS company_cash_ledger_company_created_idx
  ON company_cash_ledger (company_id, created_at DESC);

-- Generic temporary buffs/debuffs on attackable subjects (H4CK infrastructure).
CREATE TABLE IF NOT EXISTS temporary_effects (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_kind        TEXT NOT NULL
    CHECK (subject_kind IN ('npc', 'player', 'company', 'state')),
  subject_id          TEXT NOT NULL,
  effect_type         TEXT NOT NULL,
  source_account_id   UUID REFERENCES accounts(id) ON DELETE SET NULL,
  source_job_id       UUID REFERENCES hack_jobs(id) ON DELETE SET NULL,
  payload_json        JSONB NOT NULL DEFAULT '{}'::jsonb,
  status              TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'expired', 'cancelled')),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at          TIMESTAMPTZ NOT NULL,
  ended_at            TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS temporary_effects_active_subject_idx
  ON temporary_effects (subject_kind, subject_id, effect_type)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS temporary_effects_active_expires_idx
  ON temporary_effects (expires_at)
  WHERE status = 'active';

CREATE INDEX IF NOT EXISTS temporary_effects_source_idx
  ON temporary_effects (source_account_id, created_at DESC)
  WHERE source_account_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS temporary_effects_one_active_counter_hack_idx
  ON temporary_effects (subject_kind, subject_id)
  WHERE status = 'active' AND effect_type = 'counter_hack';

-- F.I.G.A. (Fighters In Glorious Arenas)
CREATE TABLE IF NOT EXISTS figa_player (
  account_id          UUID PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
  best_score          NUMERIC NOT NULL DEFAULT 0 CHECK (best_score >= 0),
  has_champion_badge  BOOLEAN NOT NULL DEFAULT FALSE,
  seen_tutorial       BOOLEAN NOT NULL DEFAULT FALSE,
  last_submit_at      TIMESTAMPTZ,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS figa_player_score_idx
  ON figa_player (best_score DESC, updated_at ASC, account_id ASC)
  WHERE best_score > 0;

CREATE TABLE IF NOT EXISTS figa_meta (
  id                   SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  champion_account_id  UUID REFERENCES accounts (id) ON DELETE SET NULL,
  prize_takeovers      INTEGER NOT NULL DEFAULT 0 CHECK (prize_takeovers >= 0),
  next_prize           TEXT NOT NULL DEFAULT '10000',
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS figa_runs (
  id           UUID PRIMARY KEY,
  account_id   UUID NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  seed         BIGINT NOT NULL,
  run_token    TEXT NOT NULL,
  client_ip    TEXT NOT NULL DEFAULT 'unknown',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at   TIMESTAMPTZ NOT NULL,
  consumed_at  TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS figa_runs_account_idx
  ON figa_runs (account_id, created_at DESC);

CREATE INDEX IF NOT EXISTS figa_runs_open_account_idx
  ON figa_runs (account_id)
  WHERE consumed_at IS NULL;

CREATE INDEX IF NOT EXISTS figa_runs_ip_created_idx
  ON figa_runs (client_ip, created_at DESC);

CREATE INDEX IF NOT EXISTS figa_runs_expires_idx
  ON figa_runs (expires_at);
CREATE INDEX IF NOT EXISTS figa_runs_consumed_idx
  ON figa_runs (consumed_at)
  WHERE consumed_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS figa_audit_log (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id        UUID NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  run_id            UUID REFERENCES figa_runs (id) ON DELETE SET NULL,
  kind              TEXT NOT NULL
    CHECK (kind IN ('suspect_timing', 'impossible_timing', 'replay_timeout')),
  score             TEXT NOT NULL DEFAULT '0',
  levels_cleared    INTEGER NOT NULL DEFAULT 0 CHECK (levels_cleared >= 0),
  elapsed_ms        INTEGER NOT NULL DEFAULT 0 CHECK (elapsed_ms >= 0),
  ticks_simulated   INTEGER NOT NULL DEFAULT 0 CHECK (ticks_simulated >= 0),
  detail            JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS figa_audit_log_account_idx
  ON figa_audit_log (account_id, created_at DESC);

CREATE INDEX IF NOT EXISTS figa_audit_log_created_idx
  ON figa_audit_log (created_at DESC);

-- Stock&Tonic (player-company + seeded world-company stock market)
CREATE TABLE IF NOT EXISTS stock_listings (
  id                              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id                      UUID UNIQUE
    REFERENCES player_companies(id) ON DELETE SET NULL,
  founder_account_id              UUID
    REFERENCES accounts(id) ON DELETE CASCADE,
  listing_kind                    TEXT NOT NULL DEFAULT 'player'
    CHECK (listing_kind IN ('player', 'npc')),
  world_target_id                 TEXT
    REFERENCES world_targets(id) ON DELETE CASCADE,
  status                          TEXT NOT NULL DEFAULT 'listed'
    CHECK (status IN ('listed', 'delisted')),
  company_name                    TEXT NOT NULL DEFAULT 'Company',
  sector_id                       TEXT NOT NULL DEFAULT '',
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
  npc_free_cash                   BIGINT NOT NULL DEFAULT 0
    CHECK (npc_free_cash >= 0),
  npc_buyback_reserve             BIGINT NOT NULL DEFAULT 0
    CHECK (npc_buyback_reserve >= 0),
  created_at                      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (
    (listing_kind = 'player' AND world_target_id IS NULL)
    OR
    (listing_kind = 'npc' AND world_target_id IS NOT NULL AND company_id IS NULL
      AND founder_account_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS stock_listings_status_idx
  ON stock_listings (status, listed_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS stock_listings_world_target_id_uidx
  ON stock_listings (world_target_id);

CREATE TABLE IF NOT EXISTS stock_holdings (
  listing_id    UUID NOT NULL REFERENCES stock_listings(id) ON DELETE CASCADE,
  account_id    UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  shares        BIGINT NOT NULL CHECK (shares >= 0),
  -- Weighted average buy price (trade price; fees excluded). CHOICE 2026-12-13.
  avg_cost      BIGINT NOT NULL DEFAULT 0 CHECK (avg_cost >= 0),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (listing_id, account_id)
);

CREATE INDEX IF NOT EXISTS stock_holdings_account_idx
  ON stock_holdings (account_id);

CREATE INDEX IF NOT EXISTS stock_holdings_listed_account_idx
  ON stock_holdings (account_id)
  WHERE shares > 0;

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

CREATE INDEX IF NOT EXISTS stock_trades_account_listing_created_idx
  ON stock_trades (account_id, listing_id, created_at);

-- Schema migrations bookkeeping
CREATE TABLE IF NOT EXISTS schema_migrations (
  id              TEXT PRIMARY KEY,
  applied_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Amarket (059)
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
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  series_id text NOT NULL,
  amount integer NOT NULL CHECK (amount > 0),
  claimed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS amarket_series_prizes_account_series_idx
  ON amarket_series_prizes (account_id, series_id);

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
  buyer_account_id uuid REFERENCES accounts(id) ON DELETE SET NULL,
  infection_active boolean NOT NULL DEFAULT FALSE,
  infection_virus_id uuid,
  infection_creator_account_id uuid,
  infection_camouflager_account_id uuid,
  infection_virus_type text
);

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

CREATE TABLE IF NOT EXISTS amarket_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Amarket Store featured offers (060)
CREATE TABLE IF NOT EXISTS amarket_store_purchases (
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  cycle_index integer NOT NULL,
  card_id text NOT NULL,
  price integer NOT NULL CHECK (price > 0),
  purchased_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, cycle_index, card_id)
);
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
  chat_last_read_at TIMESTAMPTZ,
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

CREATE TABLE IF NOT EXISTS syndicate_join_requests (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  syndicate_id           UUID NOT NULL REFERENCES syndicates(id) ON DELETE CASCADE,
  applicant_account_id   UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  status                 TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'revoked', 'expired')),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at             TIMESTAMPTZ NOT NULL,
  resolved_at            TIMESTAMPTZ,
  resolved_by_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS syndicate_join_requests_pending_pair_uidx
  ON syndicate_join_requests (syndicate_id, applicant_account_id)
  WHERE status = 'pending';

CREATE UNIQUE INDEX IF NOT EXISTS syndicate_join_requests_one_pending_applicant_uidx
  ON syndicate_join_requests (applicant_account_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS syndicate_join_requests_syndicate_pending_idx
  ON syndicate_join_requests (syndicate_id, created_at ASC)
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

-- Multiple open group attacks on the same target are allowed (Marco 2026-12-13).
-- Concurrent cap and one open attack per account stay in app code.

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
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT syndicate_chat_messages_body_len CHECK (
    char_length(body) BETWEEN 1 AND 500
  )
);

CREATE INDEX IF NOT EXISTS syndicate_chat_messages_syndicate_created_idx
  ON syndicate_chat_messages (syndicate_id, created_at DESC);
CREATE INDEX IF NOT EXISTS syndicate_chat_messages_created_idx
  ON syndicate_chat_messages (created_at DESC);

CREATE TABLE IF NOT EXISTS company_chat_messages (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    UUID NOT NULL REFERENCES player_companies(id) ON DELETE CASCADE,
  sender_id     UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  body          TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT company_chat_messages_body_len CHECK (
    char_length(body) BETWEEN 1 AND 500
  )
);

CREATE INDEX IF NOT EXISTS company_chat_messages_company_created_idx
  ON company_chat_messages (company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS company_chat_messages_created_idx
  ON company_chat_messages (created_at DESC);

CREATE TABLE IF NOT EXISTS syndicate_chat_mutes (
  syndicate_id       UUID NOT NULL REFERENCES syndicates(id) ON DELETE CASCADE,
  muted_account_id   UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  muted_by_account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  muted_until        TIMESTAMPTZ NOT NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (syndicate_id, muted_account_id)
);

-- Labeled player bots: worker quotas and pending F.I.G.A. submit.
CREATE TABLE IF NOT EXISTS player_bots (
  account_id              UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  enabled                 BOOLEAN NOT NULL DEFAULT TRUE,
  game_day                DATE,
  steal_quota             INT NOT NULL DEFAULT 0 CHECK (steal_quota >= 0),
  sell_quota              INT NOT NULL DEFAULT 0 CHECK (sell_quota >= 0),
  steal_done              INT NOT NULL DEFAULT 0 CHECK (steal_done >= 0),
  sell_done               INT NOT NULL DEFAULT 0 CHECK (sell_done >= 0),
  next_action_at          TIMESTAMPTZ,
  figa_run_id             UUID,
  figa_run_token          TEXT,
  figa_submit_after       TIMESTAMPTZ,
  figa_fight_logs         JSONB,
  figa_played_game_day    DATE,
  stock_bought_game_day   DATE,
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS player_bots_enabled_idx
  ON player_bots (enabled)
  WHERE enabled = TRUE;

-- Mail, Virus, Antivirus (migration 091). Numbers live in packages/shared/virus.ts.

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
      'listed_market', 'in_mail', 'consumed', 'showcased'
    )),
  disguise_kind           TEXT
    CHECK (
      disguise_kind IS NULL
      OR disguise_kind IN ('card', 'data', 'card_and_data', 'pack', 'component', 'special')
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
  camouflage_object_rule  BOOLEAN NOT NULL DEFAULT FALSE,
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
  infector_account_id  UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  victim_account_id    UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  virus_type           TEXT NOT NULL
    CHECK (virus_type IN (
      'cash_siphon', 'data_siphon', 'slow_hack', 'dull_hack', 'thin_loot'
    )),
  infected_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_daily_game_day  DATE,
  last_siphon_slot     TEXT,
  removed_at           TIMESTAMPTZ,
  active               BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE UNIQUE INDEX IF NOT EXISTS virus_infections_one_per_infector_type_uidx
  ON virus_infections (victim_account_id, infector_account_id, virus_type)
  WHERE active = TRUE;

CREATE INDEX IF NOT EXISTS virus_infections_victim_active_idx
  ON virus_infections (victim_account_id)
  WHERE active = TRUE;

CREATE TABLE IF NOT EXISTS mail_messages (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  from_account_id    UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  to_account_id      UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  title              TEXT NOT NULL DEFAULT '',
  body               TEXT NOT NULL DEFAULT '',
  money_amount       BIGINT NOT NULL DEFAULT 0 CHECK (money_amount >= 0),
  data_qty           INT NOT NULL DEFAULT 0 CHECK (data_qty >= 0),
  data_subject_kind  TEXT,
  data_subject_id    TEXT,
  data_subject_label TEXT,
  card_id            TEXT,
  card_qty           INT NOT NULL DEFAULT 0 CHECK (card_qty >= 0),
  virus_id           UUID REFERENCES viruses(id) ON DELETE SET NULL,
  virus_camouflaged  BOOLEAN NOT NULL DEFAULT FALSE,
  infection_active   BOOLEAN NOT NULL DEFAULT FALSE,
  infection_virus_id UUID REFERENCES viruses(id) ON DELETE SET NULL,
  infection_creator_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
  infection_camouflager_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL,
  infection_virus_type TEXT,
  additional_infection JSONB,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at            TIMESTAMPTZ,
  attachments_downloaded_at TIMESTAMPTZ
);

-- Migration 103 reduces every existing group to one infected card.
-- The other cards remain in amarket_holdings as clean cards.
CREATE TABLE IF NOT EXISTS infected_card_groups (
  id                           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id                   UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  card_id                      TEXT NOT NULL,
  qty                          INT NOT NULL CHECK (qty > 0),
  virus_id                     UUID REFERENCES viruses(id) ON DELETE SET NULL,
  creator_account_id           UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  camouflager_account_id       UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  virus_type                   TEXT NOT NULL,
  listing_id                   UUID,
  created_at                   TIMESTAMPTZ NOT NULL DEFAULT now()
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

-- Owner lock: a locked data group, card, or virus cannot be consumed, used, sold, or transferred.
CREATE TABLE IF NOT EXISTS inventory_item_locks (
  account_id  UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  item_kind   TEXT NOT NULL
    CHECK (item_kind IN ('data', 'card', 'virus', 'pack', 'component', 'special')),
  item_key    TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, item_kind, item_key)
);

CREATE INDEX IF NOT EXISTS inventory_item_locks_account_idx
  ON inventory_item_locks (account_id, item_kind);

-- Casyno: one shared jackpot and the history of its winners.
-- jackpot_units counts ten-thousandths of one money.
CREATE TABLE IF NOT EXISTS casyno_jackpot (
  id             SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  jackpot_units  BIGINT NOT NULL DEFAULT 0 CHECK (jackpot_units >= 0),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);


CREATE TABLE IF NOT EXISTS casyno_jackpot_wins (
  id          BIGSERIAL PRIMARY KEY,
  account_id  UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  bet         BIGINT NOT NULL CHECK (bet > 0),
  amount      BIGINT NOT NULL CHECK (amount > 0),
  won_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS casyno_jackpot_wins_account_idx
  ON casyno_jackpot_wins (account_id);

-- Amarket weekly shop, packs, and ServerHub components (migration 112).
ALTER TABLE viruses
  ADD COLUMN IF NOT EXISTS disguise_pack_id UUID,
  ADD COLUMN IF NOT EXISTS disguise_component_id UUID,
  ADD COLUMN IF NOT EXISTS disguise_special_id UUID;

CREATE TABLE IF NOT EXISTS inventory_packs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  pack_kind TEXT NOT NULL CHECK (pack_kind IN ('standard', 'premium')),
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

CREATE TABLE IF NOT EXISTS inventory_components (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  component_kind TEXT NOT NULL
    CHECK (component_kind IN (
      'hard_disk', 'processor', 'network_card', 'firewall_module', 'decoder'
    )),
  component_level INT NOT NULL CHECK (component_level BETWEEN 1 AND 5),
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

CREATE TABLE IF NOT EXISTS market_object_listings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  object_kind TEXT NOT NULL CHECK (object_kind IN ('pack', 'component', 'special')),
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

ALTER TABLE mail_messages
  ADD COLUMN IF NOT EXISTS pack_id UUID,
  ADD COLUMN IF NOT EXISTS component_id UUID,
  ADD COLUMN IF NOT EXISTS special_id UUID;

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

-- Amarket daily shop (migration 114). Period key is the game day.
CREATE TABLE IF NOT EXISTS amarket_shop_days (
  game_day DATE PRIMARY KEY,
  connected_players INT NOT NULL CHECK (connected_players >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS amarket_shop_day_stock (
  game_day DATE NOT NULL REFERENCES amarket_shop_days(game_day) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  stock INT NOT NULL CHECK (stock >= 0),
  remaining INT NOT NULL CHECK (remaining >= 0),
  PRIMARY KEY (game_day, sku),
  CHECK (remaining <= stock)
);

-- Vanity: UserFaces showcase, 50 special objects, 5 ultra rare cards (migration 113).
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

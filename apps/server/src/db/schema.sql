-- Future Hackers / H4CK — cumulative alpha schema (fresh installs via migrate 001–003)
-- Hidden account id = accounts.id (UUID). Public identity (UserFaces nick) comes later.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS accounts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email           TEXT NOT NULL UNIQUE,
  password_hash   TEXT NOT NULL,
  -- OAuth hooks (Google / Apple) — unused in email/password stub
  google_sub      TEXT UNIQUE,
  apple_sub       TEXT UNIQUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id      UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  token_hash      TEXT NOT NULL UNIQUE,
  expires_at      TIMESTAMPTZ NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sessions_account_id_idx ON sessions(account_id);
CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON sessions(expires_at);

-- Core player economy
CREATE TABLE IF NOT EXISTS player_state (
  account_id      UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  money           BIGINT NOT NULL DEFAULT 0 CHECK (money >= 0),
  fame            BIGINT NOT NULL DEFAULT 0 CHECK (fame >= 0),
  tracking        REAL NOT NULL DEFAULT 0 CHECK (tracking >= 0 AND tracking <= 1),
  memory_cap      INT NOT NULL DEFAULT 100,
  memory_used     INT NOT NULL DEFAULT 0 CHECK (memory_used >= 0),
  has_server      BOOLEAN NOT NULL DEFAULT FALSE,
  police_lock_until TIMESTAMPTZ,
  active_job_id   TEXT,
  last_salary_game_day DATE,
  last_login_game_day DATE,
  salary_absence_days INT NOT NULL DEFAULT 0
    CHECK (salary_absence_days >= 0 AND salary_absence_days <= 30),
  last_backup_at  TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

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

-- Store installs (UserFaces preinstalled; Store is system / always on home)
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

-- Schema migrations bookkeeping
CREATE TABLE IF NOT EXISTS schema_migrations (
  id              TEXT PRIMARY KEY,
  applied_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

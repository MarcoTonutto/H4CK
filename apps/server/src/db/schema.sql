-- Future Hackers / H4CK — minimal alpha schema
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

-- Core player economy stub (filled in later slices; keeps FK path ready)
CREATE TABLE IF NOT EXISTS player_state (
  account_id      UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  money           BIGINT NOT NULL DEFAULT 0 CHECK (money >= 0),
  fame            BIGINT NOT NULL DEFAULT 0 CHECK (fame >= 0),
  tracking        REAL NOT NULL DEFAULT 0 CHECK (tracking >= 0 AND tracking <= 1),
  memory_cap      INT NOT NULL DEFAULT 100,
  memory_used     INT NOT NULL DEFAULT 0 CHECK (memory_used >= 0),
  has_server      BOOLEAN NOT NULL DEFAULT FALSE,
  police_lock_until TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Schema migrations bookkeeping
CREATE TABLE IF NOT EXISTS schema_migrations (
  id              TEXT PRIMARY KEY,
  applied_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

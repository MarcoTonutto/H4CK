-- Entrepeniour player companies + GlobalNews23 (read-only; no extra tables).

CREATE TABLE IF NOT EXISTS player_companies (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  hq_nation_id    TEXT NOT NULL,
  sector_id       TEXT NOT NULL,
  founded_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT player_companies_name_len
    CHECK (char_length(name) >= 3 AND char_length(name) <= 40)
);

-- Alpha: one company per player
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
  joined_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, account_id)
);

CREATE INDEX IF NOT EXISTS company_employees_account_idx
  ON company_employees (account_id);

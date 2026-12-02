-- Entrepeniour "Your company" dashboard: treasury, seats, salaries, cash ledger.

ALTER TABLE player_companies
  ADD COLUMN IF NOT EXISTS cash BIGINT NOT NULL DEFAULT 0
    CHECK (cash >= 0);

ALTER TABLE company_employees
  ADD COLUMN IF NOT EXISTS daily_salary INT NOT NULL DEFAULT 100
    CHECK (daily_salary >= 0 AND daily_salary <= 10000);

ALTER TABLE company_employees
  ADD COLUMN IF NOT EXISTS absence_days INT NOT NULL DEFAULT 0
    CHECK (absence_days >= 0);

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

-- One HQ seat per company
CREATE UNIQUE INDEX IF NOT EXISTS company_seats_hq_uidx
  ON company_seats (company_id)
  WHERE is_hq = TRUE;

CREATE TABLE IF NOT EXISTS company_cash_ledger (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   UUID NOT NULL REFERENCES player_companies(id) ON DELETE CASCADE,
  amount       BIGINT NOT NULL,
  balance_after BIGINT NOT NULL CHECK (balance_after >= 0),
  kind         TEXT NOT NULL,
  memo         TEXT NOT NULL DEFAULT '',
  game_day     DATE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS company_cash_ledger_company_created_idx
  ON company_cash_ledger (company_id, created_at DESC);

-- Backfill HQ seats for companies founded before this migration
INSERT INTO company_seats (company_id, nation_id, is_hq, opened_at)
SELECT id, hq_nation_id, TRUE, founded_at
FROM player_companies pc
WHERE NOT EXISTS (
  SELECT 1 FROM company_seats s WHERE s.company_id = pc.id AND s.is_hq = TRUE
);

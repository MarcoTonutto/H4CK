-- WorkWorkWork employment + MoneyBank ledger (alpha slice)

ALTER TABLE player_state
  ADD COLUMN IF NOT EXISTS active_job_id TEXT,
  ADD COLUMN IF NOT EXISTS last_salary_game_day DATE,
  ADD COLUMN IF NOT EXISTS last_login_game_day DATE,
  ADD COLUMN IF NOT EXISTS salary_absence_days INT NOT NULL DEFAULT 0;

-- Cap absence streak at 30 (concept); allow 0..30
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'player_state_salary_absence_days_check'
  ) THEN
    ALTER TABLE player_state
      ADD CONSTRAINT player_state_salary_absence_days_check
      CHECK (salary_absence_days >= 0 AND salary_absence_days <= 30);
  END IF;
END $$;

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

-- Global world bookkeeping (midnight salary settlement watermark)
CREATE TABLE IF NOT EXISTS world_state (
  key             TEXT PRIMARY KEY,
  value           TEXT NOT NULL,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

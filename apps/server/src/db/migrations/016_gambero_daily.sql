-- Gambero post-onboarding daily jobs (1 per UTC game day, NPC targets only)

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

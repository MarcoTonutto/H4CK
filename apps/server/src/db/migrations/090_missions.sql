-- Missions app: daily / weekly / secret jobs after Gambero tutorial.
-- Historical gambero_daily_jobs stay untouched.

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
  UNIQUE (account_id, kind, period_key)
);

CREATE INDEX IF NOT EXISTS player_missions_account_status_idx
  ON player_missions (account_id, status);

CREATE INDEX IF NOT EXISTS player_missions_offered_idx
  ON player_missions (account_id, kind)
  WHERE status = 'offered';

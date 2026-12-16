-- Labeled player bots (public name ends in -bot) and worker state.
-- Human UserFaces names stay letters, numbers, underscore.
-- Bot names keep the visible -bot suffix.

ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS is_bot BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS accounts_is_bot_idx
  ON accounts (is_bot)
  WHERE is_bot = TRUE;

ALTER TABLE userfaces_profiles
  DROP CONSTRAINT IF EXISTS userfaces_nick_format;

ALTER TABLE userfaces_profiles
  ADD CONSTRAINT userfaces_nick_format CHECK (
    char_length(nick) BETWEEN 3 AND 24
    AND (
      nick ~ '^[A-Za-z0-9_]+$'
      OR nick ~ '^[A-Za-z0-9_]+-bot$'
    )
  );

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

-- F.I.G.A. (Fighters In Glorious Arenas): per-player scores + global champion prize.

CREATE TABLE IF NOT EXISTS figa_player (
  account_id          UUID PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
  best_score          BIGINT NOT NULL DEFAULT 0 CHECK (best_score >= 0),
  published           BOOLEAN NOT NULL DEFAULT FALSE,
  has_champion_badge  BOOLEAN NOT NULL DEFAULT FALSE,
  seen_tutorial       BOOLEAN NOT NULL DEFAULT FALSE,
  last_submit_at      TIMESTAMPTZ,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS figa_player_published_score_idx
  ON figa_player (published, best_score DESC)
  WHERE published = TRUE AND best_score > 0;

CREATE TABLE IF NOT EXISTS figa_meta (
  id                   SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  champion_account_id  UUID REFERENCES accounts (id) ON DELETE SET NULL,
  prize_takeovers      INTEGER NOT NULL DEFAULT 0 CHECK (prize_takeovers >= 0),
  -- Decimal string of next prize (10, 100, 1000, …) so huge values stay exact.
  next_prize           TEXT NOT NULL DEFAULT '10',
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO figa_meta (id, next_prize, prize_takeovers)
VALUES (1, '10', 0)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS figa_runs (
  id           UUID PRIMARY KEY,
  account_id   UUID NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  seed         BIGINT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at   TIMESTAMPTZ NOT NULL,
  consumed_at  TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS figa_runs_account_idx
  ON figa_runs (account_id, created_at DESC);

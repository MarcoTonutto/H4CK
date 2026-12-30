-- Casyno: one shared jackpot and the history of its winners.
-- jackpot_units counts thousandths of one money.
CREATE TABLE IF NOT EXISTS casyno_jackpot (
  id             SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  jackpot_units  BIGINT NOT NULL DEFAULT 0 CHECK (jackpot_units >= 0),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO casyno_jackpot (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS casyno_jackpot_wins (
  id          BIGSERIAL PRIMARY KEY,
  account_id  UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  bet         BIGINT NOT NULL CHECK (bet > 0),
  amount      BIGINT NOT NULL CHECK (amount > 0),
  won_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS casyno_jackpot_wins_account_idx
  ON casyno_jackpot_wins (account_id);

-- Amarket official Store featured offers: one purchase per account per cycle per card.

CREATE TABLE IF NOT EXISTS amarket_store_purchases (
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  cycle_index integer NOT NULL,
  card_id text NOT NULL,
  price integer NOT NULL CHECK (price > 0),
  purchased_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, cycle_index, card_id)
);

CREATE INDEX IF NOT EXISTS amarket_store_purchases_cycle_idx
  ON amarket_store_purchases (cycle_index, card_id);

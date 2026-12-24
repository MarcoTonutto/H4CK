-- Player lock on a BigBlackMarket inventory item: data group, card, or virus.
-- A locked item cannot be consumed, used, sold, or transferred.

CREATE TABLE IF NOT EXISTS inventory_item_locks (
  account_id  UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  item_kind   TEXT NOT NULL
    CHECK (item_kind IN ('data', 'card', 'virus')),
  item_key    TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, item_kind, item_key)
);

CREATE INDEX IF NOT EXISTS inventory_item_locks_account_idx
  ON inventory_item_locks (account_id, item_kind);

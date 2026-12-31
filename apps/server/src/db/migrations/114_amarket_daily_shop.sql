-- Amarket daily restock (Marco, 31 December 2026).
-- Period key is the game day. Old weekly tables stay for history.

CREATE TABLE IF NOT EXISTS amarket_shop_days (
  game_day DATE PRIMARY KEY,
  connected_players INT NOT NULL CHECK (connected_players >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS amarket_shop_day_stock (
  game_day DATE NOT NULL REFERENCES amarket_shop_days(game_day) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  stock INT NOT NULL CHECK (stock >= 0),
  remaining INT NOT NULL CHECK (remaining >= 0),
  PRIMARY KEY (game_day, sku),
  CHECK (remaining <= stock)
);

-- Live nation relations from product-taste similarity.
-- First snapshot is written by the server without news articles.
-- Later relation changes insert GlobalNews23 headlines.

CREATE TABLE IF NOT EXISTS nation_relations (
  nation_a    TEXT NOT NULL,
  nation_b    TEXT NOT NULL,
  relation    TEXT NOT NULL
    CHECK (relation IN ('ally', 'friend', 'indifferent', 'enemy')),
  similarity  REAL NOT NULL
    CHECK (similarity >= 0 AND similarity <= 1),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (nation_a, nation_b),
  CHECK (nation_a < nation_b)
);

CREATE TABLE IF NOT EXISTS nation_relation_news (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nation_a            TEXT NOT NULL,
  nation_b            TEXT NOT NULL,
  previous_relation   TEXT NOT NULL
    CHECK (previous_relation IN ('ally', 'friend', 'indifferent', 'enemy')),
  new_relation        TEXT NOT NULL
    CHECK (new_relation IN ('ally', 'friend', 'indifferent', 'enemy')),
  title               TEXT NOT NULL,
  body                TEXT NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (nation_a < nation_b)
);

CREATE INDEX IF NOT EXISTS nation_relation_news_created_idx
  ON nation_relation_news (created_at DESC);

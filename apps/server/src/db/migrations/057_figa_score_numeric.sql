-- F.I.G.A.: unlimited-level scores need arbitrary precision (×2.3 outgrows BIGINT).
ALTER TABLE figa_player
  ALTER COLUMN best_score TYPE NUMERIC
  USING best_score::numeric;

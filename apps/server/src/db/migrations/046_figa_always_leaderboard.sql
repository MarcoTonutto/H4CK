-- F.I.G.A.: scores always appear on the leaderboard (remove publish switch).

DROP INDEX IF EXISTS figa_player_published_score_idx;

ALTER TABLE figa_player DROP COLUMN IF EXISTS published;

CREATE INDEX IF NOT EXISTS figa_player_score_idx
  ON figa_player (best_score DESC, updated_at ASC, account_id ASC)
  WHERE best_score > 0;

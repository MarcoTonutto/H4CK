-- NPC people available money floor 1_000..100_000 (was 10_000..100_000).
-- Companies unchanged. Jackpot variance is computed at scam time (not stored).

UPDATE world_targets
SET money = ROUND(
  1000 + LEAST(1.0, GREATEST(0.0, (sec_rating - 1)::float / 39.0)) * 99000
)::BIGINT
WHERE kind = 'npc';

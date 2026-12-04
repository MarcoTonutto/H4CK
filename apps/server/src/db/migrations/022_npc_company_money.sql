-- Deterministic available money for seeded NPC people / NPC companies from sec_rating.
-- NPC: 10_000..100_000 linear Sec 1..40
-- Company: 100_000..1_000_000 linear Sec 100..320
-- Scam no longer depletes these balances (server logic); column kept in sync for UI.

UPDATE world_targets
SET money = ROUND(
  10000 + LEAST(1.0, GREATEST(0.0, (sec_rating - 1)::float / 39.0)) * 90000
)::BIGINT
WHERE kind = 'npc';

UPDATE world_targets
SET money = ROUND(
  100000 + LEAST(1.0, GREATEST(0.0, (sec_rating - 100)::float / 220.0)) * 900000
)::BIGINT
WHERE kind = 'company';

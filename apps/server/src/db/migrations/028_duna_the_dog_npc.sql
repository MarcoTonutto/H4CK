-- Softest tutorial person NPC: DunaTheDog.
-- Absolute Sec 1 (soft band). Fixed scam money 10 (override; never depletes).
-- Steal duration is fixed in shared code (10 seconds), not from the Sec curve.

INSERT INTO world_targets (id, kind, label, difficulty, data_stock, money, security, sec_rating)
VALUES
  (
    'npc-duna-the-dog',
    'npc',
    'DunaTheDog',
    0.04,
    3,
    10,
    0.04,
    1
  )
ON CONFLICT (id) DO UPDATE SET
  kind = EXCLUDED.kind,
  label = EXCLUDED.label,
  difficulty = EXCLUDED.difficulty,
  data_stock = EXCLUDED.data_stock,
  money = EXCLUDED.money,
  security = EXCLUDED.security,
  sec_rating = EXCLUDED.sec_rating;

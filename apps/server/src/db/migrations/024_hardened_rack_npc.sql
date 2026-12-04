-- Strongest person NPC: Sec ≈ Firewall at server level 10 (62); fixed money 500_000.
-- Provisional label HardenedRack_NPC — only person NPC outside 1k–100k Sec lerp.
-- Same infinite (non-depleting) scam rules as other person NPCs.

INSERT INTO world_targets (id, kind, label, difficulty, data_stock, money, security, sec_rating)
VALUES
  (
    'npc-hardened-rack',
    'npc',
    'HardenedRack_NPC',
    1.0,
    30,
    500000,
    1.0,
    62
  )
ON CONFLICT (id) DO UPDATE SET
  kind = EXCLUDED.kind,
  label = EXCLUDED.label,
  difficulty = EXCLUDED.difficulty,
  data_stock = EXCLUDED.data_stock,
  money = EXCLUDED.money,
  security = EXCLUDED.security,
  sec_rating = EXCLUDED.sec_rating;

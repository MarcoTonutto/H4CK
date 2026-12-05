-- Soften CafeWiFi_NPC (Gambero first Steal/Scam target) to absolute Sec 1.
-- With starter server Bandwidth 10: steal = max(15, 120×1/10×2) = 24 minutes.
-- Money follows worldNpcAvailableMoney(1) = 1000.

UPDATE world_targets
SET sec_rating = 1,
    money = 1000
WHERE id = 'npc-cafe-wifi';

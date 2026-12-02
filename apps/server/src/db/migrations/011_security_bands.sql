-- Absolute Sec rating for world targets + pyramid NPC/company seeds.
-- Company Sec = 100+prod (stored as sec_rating). NPC = absolute Sec.
-- Counts: more soft → fewer elite; ≥1 per band.

ALTER TABLE world_targets
  ADD COLUMN IF NOT EXISTS sec_rating INT NOT NULL DEFAULT 1
    CHECK (sec_rating >= 1);

UPDATE world_targets
SET sec_rating = GREATEST(
  1,
  CASE kind
    WHEN 'npc' THEN ROUND(LEAST(1, GREATEST(0, difficulty)) * 20)::INT
    WHEN 'company' THEN 100 + GREATEST(1, data_stock * 5)
    WHEN 'state' THEN 250 * GREATEST(
      1,
      ROUND((LEAST(1, GREATEST(0, difficulty)) * 40 + data_stock) / 20.0)::INT
    )
    ELSE 1
  END
);

-- NPCs: 6 soft / 4 easy / 3 mid / 2 hard / 1 elite
INSERT INTO world_targets (id, kind, label, difficulty, data_stock, money, security, sec_rating)
VALUES
  ('npc-cafe-wifi', 'npc', 'CafeWiFi_NPC', 0.08, 4, 900, 0.08, 2),
  ('npc-parking-meter', 'npc', 'ParkingMeter_NPC', 0.05, 3, 600, 0.05, 1),
  ('npc-library-wifi', 'npc', 'LibraryWifi_NPC', 0.1, 5, 1100, 0.1, 2),
  ('npc-vending-iot', 'npc', 'VendingIoT_NPC', 0.06, 3, 700, 0.06, 1),
  ('npc-motel-guest', 'npc', 'MotelGuestWifi_NPC', 0.12, 4, 1000, 0.12, 2),
  ('npc-school-portal', 'npc', 'SchoolPortal_NPC', 0.15, 5, 1400, 0.15, 3),
  ('npc-delivery-bot', 'npc', 'DeliveryBot_NPC', 0.22, 6, 1800, 0.2, 4),
  ('npc-corner-pos', 'npc', 'CornerShop_POS', 0.28, 7, 2800, 0.25, 6),
  ('npc-foodtruck-pos', 'npc', 'FoodTruck_POS', 0.25, 6, 2200, 0.22, 5),
  ('npc-gym-member', 'npc', 'GymMemberDesk_NPC', 0.3, 8, 3200, 0.28, 6),
  ('npc-office-print', 'npc', 'OfficePrinter_NPC', 0.42, 10, 5000, 0.35, 9),
  ('npc-clinic-records', 'npc', 'ClinicRecords_NPC', 0.5, 12, 7000, 0.42, 11),
  ('npc-local-news-cms', 'npc', 'LocalNewsCMS_NPC', 0.55, 11, 6500, 0.45, 12),
  ('npc-logistics-hub', 'npc', 'RegionalLogistics_NPC', 0.75, 16, 14000, 0.65, 18),
  ('npc-city-cctv', 'npc', 'CityCCTV_Contractor', 0.85, 18, 18000, 0.75, 22),
  ('npc-industrial-plc', 'npc', 'IndustrialPLC_Blackbox', 0.95, 24, 40000, 0.9, 40)
ON CONFLICT (id) DO UPDATE SET
  kind = EXCLUDED.kind,
  label = EXCLUDED.label,
  difficulty = EXCLUDED.difficulty,
  data_stock = EXCLUDED.data_stock,
  money = EXCLUDED.money,
  security = EXCLUDED.security,
  sec_rating = EXCLUDED.sec_rating;

-- Companies: soft 12 / easy 7 / mid 4 / hard 2 / elite 2
INSERT INTO world_targets (id, kind, label, difficulty, data_stock, money, security, sec_rating)
VALUES
  ('company-civicnet-domo', 'company', 'CivicNet Domo', 0.12, 4, 1500, 0.1, 100),
  ('company-heliora-ethica', 'company', 'Heliora Ethica Labs', 0.14, 5, 4200, 0.12, 102),
  ('company-verdant-ledger', 'company', 'Verdant Ledger Partners', 0.15, 5, 3800, 0.12, 101),
  ('company-coralreach', 'company', 'Coralreach Fisheries', 0.16, 5, 2800, 0.12, 103),
  ('company-peoples-ore', 'company', 'People''s Ore Collective', 0.15, 4, 2600, 0.12, 100),
  ('company-signalweave', 'company', 'Signalweave Studio', 0.13, 4, 2400, 0.1, 101),
  ('company-hillcroft-foods', 'company', 'Hillcroft Niche Foods', 0.12, 4, 2100, 0.1, 100),
  ('company-frontier-korr', 'company', 'Frontier Korr Security', 0.18, 5, 3100, 0.15, 104),
  ('company-sanctara-harvest', 'company', 'Sanctara Harvest Co-op', 0.17, 6, 3600, 0.14, 105),
  ('company-sunveil-hospitality', 'company', 'Sunveil Hospitality Group', 0.2, 7, 5200, 0.18, 108),
  ('company-softpay', 'company', 'SoftPay Inc.', 0.16, 6, 8000, 0.14, 102),
  ('company-quickloan', 'company', 'QuickLoan Co.', 0.19, 7, 9000, 0.16, 106),
  ('company-veldrik-security', 'company', 'Veldrik Security Works', 0.35, 9, 12000, 0.32, 118),
  ('company-maison-mallare', 'company', 'Maison Mallaré', 0.38, 10, 15000, 0.35, 122),
  ('company-tidegate-maritime', 'company', 'Tidegate Maritime', 0.4, 10, 18000, 0.38, 125),
  ('company-unidas-retail', 'company', 'Unidas Retail Standards', 0.36, 9, 14000, 0.34, 116),
  ('company-clearspan-bank', 'company', 'Clearspan Trade Bank', 0.42, 11, 22000, 0.4, 128),
  ('company-pipehold-energy', 'company', 'Pipehold Energy', 0.4, 10, 17000, 0.38, 124),
  ('company-nordforge-steel', 'company', 'Nordforge Steel Concern', 0.62, 16, 45000, 0.55, 145),
  ('company-paraten-greenways', 'company', 'Paraten Greenways', 0.58, 15, 40000, 0.52, 140),
  ('company-deepvein-commodities', 'company', 'Deepvein Commodities', 0.65, 17, 52000, 0.58, 155),
  ('company-goroenergo', 'company', 'GoroEnergo Export', 0.72, 19, 60000, 0.65, 180),
  ('company-tuscar-foundries', 'company', 'Tuscar Heavy Foundries', 0.8, 21, 75000, 0.72, 200),
  ('company-karnavex-arms', 'company', 'Karnavex Arms Group', 0.9, 24, 120000, 0.85, 280),
  ('company-aetherion-systems', 'company', 'Aetherion Systems', 0.92, 26, 140000, 0.88, 320)
ON CONFLICT (id) DO UPDATE SET
  kind = EXCLUDED.kind,
  label = EXCLUDED.label,
  difficulty = EXCLUDED.difficulty,
  data_stock = EXCLUDED.data_stock,
  money = EXCLUDED.money,
  security = EXCLUDED.security,
  sec_rating = EXCLUDED.sec_rating;

-- Drop accidental extra if a previous draft created it (no-op when absent)
DELETE FROM world_targets WHERE id IN (
  'company-sunveil-was-mid',
  'company-maison-was-extra',
  'company-weren-pipehold-dup',
  'company-boloenta-clearspan-note'
);

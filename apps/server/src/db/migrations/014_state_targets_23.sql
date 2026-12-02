-- Align H4CK state targets to the 23 nations in shared geopolitics seed.
-- Sec = 250 × stateTempPower(allies×5 + friends + companies in territory).
-- Allies = tight cliques (Berendir/Unidas/Samassa, Goro/Tuscaria/Golia, Parateni/Malla/Domo).
-- Retire Portalia / Nordwick placeholders.

-- Drop placeholder states (no FK from packets/jobs; orphan subject ids ok for alpha).
DELETE FROM world_targets
WHERE id IN ('state-portalia', 'state-nordwick');

INSERT INTO world_targets (id, kind, label, difficulty, data_stock, money, security, sec_rating)
VALUES
  ('state-golia', 'state', 'Golia', 0.75, 22, 160000, 0.75, 3500),
  ('state-braka', 'state', 'Braka', 0.5, 14, 90000, 0.5, 1250),
  ('state-domo', 'state', 'Domo', 0.25, 8, 45000, 0.25, 3250),
  ('state-goro', 'state', 'Union of the States of Goro', 0.75, 22, 160000, 0.75, 3500),
  ('state-tuscaria', 'state', 'Alliance of Tuscaria', 0.75, 22, 160000, 0.75, 3250),
  ('state-homiria_nord', 'state', 'Northern Homiria', 0.75, 22, 160000, 0.75, 1250),
  ('state-homiria_sud', 'state', 'Southern Homiria', 0.5, 14, 90000, 0.5, 1250),
  ('state-amaran', 'state', 'Amaran', 0.25, 8, 45000, 0.25, 1500),
  ('state-lowe', 'state', 'Lowe', 0.25, 8, 45000, 0.25, 1500),
  ('state-soveriti', 'state', 'Soveriti', 0.5, 14, 90000, 0.5, 500),
  ('state-malla', 'state', 'Kingdom of Malla', 0.5, 14, 90000, 0.5, 3500),
  ('state-parateni', 'state', 'Union of the Parateni Kingdoms', 0.75, 22, 160000, 0.75, 3250),
  ('state-berendir', 'state', 'United States of Berendir', 0.75, 22, 160000, 0.75, 3500),
  ('state-samassa', 'state', 'Samassa', 0.5, 14, 90000, 0.5, 3000),
  ('state-unidas', 'state', 'Unidas', 0.5, 14, 90000, 0.5, 3250),
  ('state-domoria', 'state', 'Domoria', 0.75, 22, 160000, 0.75, 500),
  ('state-boloenta', 'state', 'Boloenta', 0.5, 14, 90000, 0.5, 750),
  ('state-weren', 'state', 'Weren', 0.5, 14, 90000, 0.5, 1250),
  ('state-jota', 'state', 'Jota', 0.25, 8, 45000, 0.25, 500),
  ('state-zaniry', 'state', 'Zaniry', 0.25, 8, 45000, 0.25, 500),
  ('state-amyriad', 'state', 'Amyriad', 0.25, 8, 45000, 0.25, 1250),
  ('state-lasty', 'state', 'Lasty', 0.25, 8, 45000, 0.25, 750),
  ('state-porran', 'state', 'Porran', 0.25, 8, 45000, 0.25, 750)
ON CONFLICT (id) DO UPDATE SET
  kind = EXCLUDED.kind,
  label = EXCLUDED.label,
  difficulty = EXCLUDED.difficulty,
  data_stock = EXCLUDED.data_stock,
  money = EXCLUDED.money,
  security = EXCLUDED.security,
  sec_rating = EXCLUDED.sec_rating;

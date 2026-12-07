-- F.I.G.A. champion prize is a fixed 10 000 each time first place changes hands.
-- Align stored next_prize (legacy ×10 ladder rows) and the column default.

UPDATE figa_meta
SET next_prize = '10000',
    updated_at = now()
WHERE id = 1;

ALTER TABLE figa_meta
  ALTER COLUMN next_prize SET DEFAULT '10000';

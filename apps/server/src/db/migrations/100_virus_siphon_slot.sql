-- Cash Siphon and Data Siphon fire every 3 hours, not once per game day.
-- last_daily_game_day stays for older rows; new runs write last_siphon_slot.

ALTER TABLE virus_infections
  ADD COLUMN IF NOT EXISTS last_siphon_slot TEXT;

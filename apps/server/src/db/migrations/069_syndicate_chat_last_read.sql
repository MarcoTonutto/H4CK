-- Per-member Cipher read cursor for header unread and tray.

ALTER TABLE syndicate_members
  ADD COLUMN IF NOT EXISTS chat_last_read_at TIMESTAMPTZ;

-- Mail: required title, attachments wait until the recipient downloads them.
-- Existing rows keep delivered attachments (already taken).

ALTER TABLE mail_messages
  ADD COLUMN IF NOT EXISTS title TEXT NOT NULL DEFAULT '';

ALTER TABLE mail_messages
  ADD COLUMN IF NOT EXISTS attachments_downloaded_at TIMESTAMPTZ;

UPDATE mail_messages
SET attachments_downloaded_at = COALESCE(attachments_downloaded_at, created_at)
WHERE attachments_downloaded_at IS NULL;

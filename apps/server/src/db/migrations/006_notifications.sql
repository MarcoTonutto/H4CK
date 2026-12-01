-- OS shell notification log (persistent history + unread)

CREATE TABLE IF NOT EXISTS os_notifications (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id      UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind            TEXT NOT NULL
    CHECK (kind IN (
      'hack_complete',
      'salary',
      'chat_message',
      'police_lock',
      'system'
    )),
  title           TEXT NOT NULL,
  body            TEXT NOT NULL DEFAULT '',
  href_json       JSONB,
  meta_json       JSONB,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at         TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS os_notifications_account_created_idx
  ON os_notifications (account_id, created_at DESC);

CREATE INDEX IF NOT EXISTS os_notifications_account_unread_idx
  ON os_notifications (account_id)
  WHERE read_at IS NULL;

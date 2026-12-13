-- Moderation queue: report status, content snapshot, global mute,
-- extra indexes on tables that grow with new players, and admin warning
-- notification kind. Existing userfaces_reports rows become pending.

ALTER TABLE userfaces_reports
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'userfaces',
  ADD COLUMN IF NOT EXISTS snapshot_body TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS snapshot_nick TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS source_message_id UUID,
  ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS resolved_by UUID REFERENCES accounts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS resolution_note TEXT NOT NULL DEFAULT '';

ALTER TABLE userfaces_reports
  DROP CONSTRAINT IF EXISTS userfaces_reports_status_check;
ALTER TABLE userfaces_reports
  ADD CONSTRAINT userfaces_reports_status_check
  CHECK (status IN ('pending', 'ignored', 'warned', 'muted', 'blocked'));

ALTER TABLE userfaces_reports
  DROP CONSTRAINT IF EXISTS userfaces_reports_source_check;
ALTER TABLE userfaces_reports
  ADD CONSTRAINT userfaces_reports_source_check
  CHECK (source IN ('userfaces', 'direct_message', 'syndicate_chat'));

ALTER TABLE userfaces_reports
  DROP CONSTRAINT IF EXISTS userfaces_reports_snapshot_body_len;
ALTER TABLE userfaces_reports
  ADD CONSTRAINT userfaces_reports_snapshot_body_len
  CHECK (char_length(snapshot_body) <= 500);

ALTER TABLE userfaces_reports
  DROP CONSTRAINT IF EXISTS userfaces_reports_snapshot_nick_len;
ALTER TABLE userfaces_reports
  ADD CONSTRAINT userfaces_reports_snapshot_nick_len
  CHECK (char_length(snapshot_nick) <= 24);

ALTER TABLE userfaces_reports
  DROP CONSTRAINT IF EXISTS userfaces_reports_resolution_note_len;
ALTER TABLE userfaces_reports
  ADD CONSTRAINT userfaces_reports_resolution_note_len
  CHECK (char_length(resolution_note) <= 500);

UPDATE userfaces_reports r
SET snapshot_nick = COALESCE(p.nick, r.snapshot_nick),
    source = CASE
      WHEN r.note LIKE '[syndicate_chat:%' THEN 'syndicate_chat'
      WHEN r.message_id IS NOT NULL THEN 'direct_message'
      ELSE r.source
    END
FROM userfaces_profiles p
WHERE p.account_id = r.reported_id
  AND (r.snapshot_nick = '' OR r.source = 'userfaces');

UPDATE userfaces_reports r
SET snapshot_body = LEFT(COALESCE(m.body, r.snapshot_body), 500)
FROM chat_messages m
WHERE r.message_id = m.id
  AND r.snapshot_body = '';

UPDATE userfaces_reports
SET source_message_id = (
  substring(note from '\[syndicate_chat:([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\]')
)::uuid
WHERE source = 'syndicate_chat'
  AND source_message_id IS NULL
  AND note ~ '\[syndicate_chat:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\]';

CREATE INDEX IF NOT EXISTS userfaces_reports_status_created_idx
  ON userfaces_reports (status, created_at DESC);
CREATE INDEX IF NOT EXISTS userfaces_reports_reported_idx
  ON userfaces_reports (reported_id, created_at DESC);
CREATE INDEX IF NOT EXISTS userfaces_reports_reporter_idx
  ON userfaces_reports (reporter_id, created_at DESC);

CREATE TABLE IF NOT EXISTS account_moderation (
  account_id     UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  muted_until    TIMESTAMPTZ,
  mute_reason    TEXT NOT NULL DEFAULT '',
  warn_count     INTEGER NOT NULL DEFAULT 0 CHECK (warn_count >= 0),
  last_warned_at TIMESTAMPTZ,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT account_moderation_mute_reason_len CHECK (char_length(mute_reason) <= 500)
);

CREATE INDEX IF NOT EXISTS account_moderation_muted_until_idx
  ON account_moderation (muted_until)
  WHERE muted_until IS NOT NULL;

ALTER TABLE os_notifications
  DROP CONSTRAINT IF EXISTS os_notifications_kind_check;

ALTER TABLE os_notifications
  ADD CONSTRAINT os_notifications_kind_check
  CHECK (kind IN (
    'hack_complete',
    'salary',
    'money_move',
    'chat_message',
    'police_lock',
    'system',
    'spy_probe',
    'hidden_port_probe',
    'company_sabotage',
    'company_income_reduced',
    'company_cash_negative',
    'company_cash_negative_warning',
    'company_auto_closed',
    'nation_services_blocked',
    'counter_hack_active',
    'syndicate_invite',
    'syndicate_kick',
    'syndicate_dissolve',
    'syndicate_succession',
    'syndicate_group_attack',
    'syndicate_chat_message',
    'company_chat_message',
    'syndicate_join_request',
    'syndicate_join_accepted',
    'syndicate_join_rejected',
    'admin_warning'
  ));

-- Load: indexes on tables that grow with signups and chat.
CREATE INDEX IF NOT EXISTS accounts_created_idx
  ON accounts (created_at DESC);
CREATE INDEX IF NOT EXISTS chat_messages_created_idx
  ON chat_messages (created_at DESC);
CREATE INDEX IF NOT EXISTS syndicate_chat_messages_created_idx
  ON syndicate_chat_messages (created_at DESC);
CREATE INDEX IF NOT EXISTS company_chat_messages_created_idx
  ON company_chat_messages (created_at DESC);
CREATE INDEX IF NOT EXISTS figa_runs_consumed_idx
  ON figa_runs (consumed_at)
  WHERE consumed_at IS NOT NULL;

ALTER TABLE syndicate_chat_messages
  DROP CONSTRAINT IF EXISTS syndicate_chat_messages_body_len;
ALTER TABLE syndicate_chat_messages
  ADD CONSTRAINT syndicate_chat_messages_body_len
  CHECK (char_length(body) BETWEEN 1 AND 500);

ALTER TABLE company_chat_messages
  DROP CONSTRAINT IF EXISTS company_chat_messages_body_len;
ALTER TABLE company_chat_messages
  ADD CONSTRAINT company_chat_messages_body_len
  CHECK (char_length(body) BETWEEN 1 AND 500);

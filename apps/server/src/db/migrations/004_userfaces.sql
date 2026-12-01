-- UserFaces alpha: unique nick, profile, DM chat, mute/block/report

CREATE TABLE IF NOT EXISTS userfaces_profiles (
  account_id   UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  nick         TEXT NOT NULL,
  nick_lower   TEXT NOT NULL,
  bio          TEXT NOT NULL DEFAULT '',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT userfaces_nick_format CHECK (
    char_length(nick) BETWEEN 3 AND 24
    AND nick ~ '^[A-Za-z0-9_]+$'
  ),
  CONSTRAINT userfaces_bio_len CHECK (char_length(bio) <= 160)
);

CREATE UNIQUE INDEX IF NOT EXISTS userfaces_profiles_nick_lower_uidx
  ON userfaces_profiles (nick_lower);

CREATE TABLE IF NOT EXISTS chat_conversations (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Exactly two participants for alpha DMs (enforced in app code)
CREATE TABLE IF NOT EXISTS chat_participants (
  conversation_id UUID NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
  account_id      UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  joined_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, account_id)
);

CREATE INDEX IF NOT EXISTS chat_participants_account_idx
  ON chat_participants (account_id);

CREATE TABLE IF NOT EXISTS chat_messages (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id  UUID NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
  sender_id        UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  body             TEXT NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chat_messages_body_len CHECK (
    char_length(body) BETWEEN 1 AND 500
  )
);

CREATE INDEX IF NOT EXISTS chat_messages_conversation_created_idx
  ON chat_messages (conversation_id, created_at DESC);

CREATE TABLE IF NOT EXISTS userfaces_mutes (
  account_id        UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  muted_account_id  UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, muted_account_id),
  CONSTRAINT userfaces_mutes_no_self CHECK (account_id <> muted_account_id)
);

CREATE TABLE IF NOT EXISTS userfaces_blocks (
  account_id          UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  blocked_account_id  UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, blocked_account_id),
  CONSTRAINT userfaces_blocks_no_self CHECK (account_id <> blocked_account_id)
);

CREATE TABLE IF NOT EXISTS userfaces_reports (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id      UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  reported_id      UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  reason           TEXT NOT NULL,
  note             TEXT NOT NULL DEFAULT '',
  message_id       UUID REFERENCES chat_messages(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT userfaces_reports_no_self CHECK (reporter_id <> reported_id),
  CONSTRAINT userfaces_reports_reason CHECK (
    reason IN ('spam', 'harassment', 'scam', 'other')
  ),
  CONSTRAINT userfaces_reports_note_len CHECK (char_length(note) <= 500)
);

CREATE INDEX IF NOT EXISTS userfaces_reports_created_idx
  ON userfaces_reports (created_at DESC);

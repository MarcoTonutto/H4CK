-- Company group chat (player companies): messages + per-employee read cursor.
-- Mirrors syndicate Cipher unread (chat_last_read_at), without mute/upgrades.

ALTER TABLE company_employees
  ADD COLUMN IF NOT EXISTS chat_last_read_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS company_chat_messages (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    UUID NOT NULL REFERENCES player_companies(id) ON DELETE CASCADE,
  sender_id     UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  body          TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS company_chat_messages_company_created_idx
  ON company_chat_messages (company_id, created_at DESC);

-- Allow excluded shell kind (unread stays on the company header icon).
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
    'syndicate_join_rejected'
  ));

-- Syndicate join requests (applicant search + officer accept/reject)
-- and notification kinds for join flow / chat alerts.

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
    'syndicate_join_request',
    'syndicate_join_accepted',
    'syndicate_join_rejected'
  ));

CREATE TABLE IF NOT EXISTS syndicate_join_requests (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  syndicate_id           UUID NOT NULL REFERENCES syndicates(id) ON DELETE CASCADE,
  applicant_account_id   UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  status                 TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'revoked', 'expired')),
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at             TIMESTAMPTZ NOT NULL,
  resolved_at            TIMESTAMPTZ,
  resolved_by_account_id UUID REFERENCES accounts(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS syndicate_join_requests_pending_pair_uidx
  ON syndicate_join_requests (syndicate_id, applicant_account_id)
  WHERE status = 'pending';

CREATE UNIQUE INDEX IF NOT EXISTS syndicate_join_requests_one_pending_applicant_uidx
  ON syndicate_join_requests (applicant_account_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS syndicate_join_requests_syndicate_pending_idx
  ON syndicate_join_requests (syndicate_id, created_at ASC)
  WHERE status = 'pending';

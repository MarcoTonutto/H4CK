-- Repeatable set prizes, play-drop audit kinds already unconstrained,
-- and Amarket card/pack OS notification kinds.

ALTER TABLE amarket_series_prizes
  ADD COLUMN IF NOT EXISTS id uuid;

UPDATE amarket_series_prizes
SET id = gen_random_uuid()
WHERE id IS NULL;

ALTER TABLE amarket_series_prizes
  ALTER COLUMN id SET DEFAULT gen_random_uuid(),
  ALTER COLUMN id SET NOT NULL;

ALTER TABLE amarket_series_prizes
  DROP CONSTRAINT IF EXISTS amarket_series_prizes_pkey;

ALTER TABLE amarket_series_prizes
  ADD PRIMARY KEY (id);

CREATE INDEX IF NOT EXISTS amarket_series_prizes_account_series_idx
  ON amarket_series_prizes (account_id, series_id);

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
    'admin_warning',
    'amarket_card',
    'amarket_pack'
  ));

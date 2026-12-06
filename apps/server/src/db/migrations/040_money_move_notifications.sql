-- Money movement OS notifications (from MoneyBank ledger) + kind check refresh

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
    'nation_services_blocked',
    'counter_hack_active'
  ));

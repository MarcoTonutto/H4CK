-- Entrepeniour: lifetime seat opens, HQ move support, negative company cash,
-- continuous red-day tracking for automatic close.

ALTER TABLE player_companies
  DROP CONSTRAINT IF EXISTS player_companies_cash_check;

ALTER TABLE player_companies
  ADD COLUMN IF NOT EXISTS seats_opened_count INT NOT NULL DEFAULT 1
    CHECK (seats_opened_count >= 1);

ALTER TABLE player_companies
  ADD COLUMN IF NOT EXISTS negative_since_game_day DATE;

ALTER TABLE player_companies
  ADD COLUMN IF NOT EXISTS negative_warning_sent BOOLEAN NOT NULL DEFAULT FALSE;

-- Existing companies: lifetime opens = current seat count (close did not exist yet).
UPDATE player_companies pc
SET seats_opened_count = GREATEST(
  1,
  (
    SELECT COUNT(*)::int
    FROM company_seats s
    WHERE s.company_id = pc.id
  )
)
WHERE TRUE;

ALTER TABLE company_cash_ledger
  DROP CONSTRAINT IF EXISTS company_cash_ledger_balance_after_check;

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
    'counter_hack_active'
  ));

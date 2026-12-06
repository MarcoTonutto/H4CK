-- GlobalNews23 is now a free core app (price 0), preinstalled for everyone.
-- Existing installs keep their paid_price (no refund). Missing rows get 0.

INSERT INTO installed_apps (account_id, app_id, paid_price)
SELECT account_id, 'globalnews23', 0
FROM player_state
ON CONFLICT DO NOTHING;

-- GlobalNews23 stays free (price 0) but is no longer preinstalled for new accounts.
-- Existing installed_apps rows for globalnews23 are kept on purpose (do not DELETE).
-- New players download it free from the Store, same flow as MoneyBank.
-- Auth / ensurePreinstalledApps / installStoreApp stop auto-inserting it.
SELECT 1;

-- Gambero is a world NPC mailbox identity, not a player account.
-- Keep the stable UUID so existing DM / chat_participants / chat_messages
-- foreign keys stay valid. No world reset; real player rows untouched.

ALTER TABLE accounts
  ADD COLUMN IF NOT EXISTS is_npc BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN accounts.is_npc IS
  'True for non-player mailbox identities (Gambero). Excluded from player counts, Admin lists, targeting, and login.';

UPDATE accounts
SET is_npc = TRUE,
    updated_at = now()
WHERE id = 'a0000000-0000-4000-8000-000000000001';

-- Defense in depth: no live sessions for the NPC mailbox.
DELETE FROM sessions
WHERE account_id = 'a0000000-0000-4000-8000-000000000001';

CREATE INDEX IF NOT EXISTS accounts_is_npc_idx
  ON accounts (is_npc)
  WHERE is_npc = TRUE;

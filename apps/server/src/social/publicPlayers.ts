/**
 * Closed accounts keep a unique public name in the database, but they
 * must not appear in player search, lists, leaderboards, markets, or chat.
 * Admin tools still see them.
 */
export const PUBLIC_PLAYER_ACCOUNT_SQL =
  "a.is_npc = FALSE AND a.anonymized_at IS NULL";

/**
 * Global chat mute from the Admin report queue.
 */
import { pool } from "../db/pool.js";
import { SocialError } from "../social/errors.js";

export const ACCOUNT_MUTED_MESSAGE =
  "You are muted. You cannot send messages right now.";

export async function getAccountMuteUntil(
  accountId: string,
): Promise<Date | null> {
  const { rows } = await pool.query<{ muted_until: Date }>(
    `SELECT muted_until FROM account_moderation
     WHERE account_id = $1 AND muted_until > now()`,
    [accountId],
  );
  return rows[0]?.muted_until ?? null;
}

export async function assertAccountCanSpeak(accountId: string): Promise<void> {
  const until = await getAccountMuteUntil(accountId);
  if (until) {
    throw new SocialError(ACCOUNT_MUTED_MESSAGE, 403, "MUTED");
  }
}

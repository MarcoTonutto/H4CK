/**
 * Smoke helper: mark Gambero onboarding done so tutorial Store apps
 * (WorkWorkWork / ServerHub / H4CK / BigBlackMarket) can be Get for free
 * via installStoreApp without walking the full tutorial.
 */
import { pool } from "../db/pool.js";

export async function markGamberoTutorialDone(
  accountId: string,
): Promise<void> {
  await pool.query(
    `INSERT INTO gambero_onboarding (account_id, step, completed_at, messages_sent)
     VALUES ($1, 'done', now(), '["onb.final.02"]'::jsonb)
     ON CONFLICT (account_id) DO UPDATE
       SET step = 'done',
           completed_at = COALESCE(gambero_onboarding.completed_at, now()),
           messages_sent = CASE
             WHEN gambero_onboarding.messages_sent ? 'onb.final.02'
               THEN gambero_onboarding.messages_sent
             ELSE gambero_onboarding.messages_sent || '["onb.final.02"]'::jsonb
           END`,
    [accountId],
  );
}

/**
 * Smoke helper: mark Gambero onboarding done so tutorial Store apps
 * (WorkWorkWork / ServerHub / H4CK / BigBlackMarket) can be Get for free
 * via installStoreApp without walking the full tutorial.
 */
import { MISSIONS_DAILY_COUNT } from "@h4ck/shared";
import { getGlobalClock } from "../clock.js";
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

/** Finished daily jobs keep random mission rewards out of the balances. */
export async function closeDailyMissions(accountId: string): Promise<void> {
  await pool.query(
    `INSERT INTO player_missions (
       account_id, kind, period_key, slot, status, title, brief, completed_at
     ) SELECT $1, 'daily', $2, slot, 'completed', 'Daily mission', 'Done', now()
       FROM generate_series(1, $3::int) AS slot
     ON CONFLICT DO NOTHING`,
    [accountId, getGlobalClock().gameDayUtc, MISSIONS_DAILY_COUNT],
  );
}

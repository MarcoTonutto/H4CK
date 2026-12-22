/**
 * Gambero Mail mission: install Mail and send a collectible card
 * to another player. Separate from tutorial steps so a later
 * per-app mission worker can fold this in.
 */
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { isAppInstalled } from "../economy/store.js";
import { deliverGamberoBody } from "./chat.js";

export async function readMailMission(accountId: string): Promise<{
  active: boolean;
  mailInstalled: boolean;
  cardSent: boolean;
  done: boolean;
  hint: string;
}> {
  const { rows: onb } = await pool.query<{ step: string }>(
    `SELECT step FROM gambero_onboarding WHERE account_id = $1`,
    [accountId],
  );
  const tutorialDone = onb[0]?.step === "done";
  const { rows } = await pool.query<{
    mail_installed: boolean;
    card_sent: boolean;
    completed_at: Date | null;
  }>(
    `SELECT mail_installed, card_sent, completed_at
     FROM gambero_mail_mission WHERE account_id = $1`,
    [accountId],
  );
  const mailInstalled =
    rows[0]?.mail_installed || (await isAppInstalled(accountId, "mail"));
  const cardSent = Boolean(rows[0]?.card_sent);
  const done = Boolean(rows[0]?.completed_at) || (mailInstalled && cardSent);
  const active = tutorialDone && !done;
  let hint = "";
  if (active && !mailInstalled) {
    hint = "Gambero: install Mail from Store, then send a collectible card to another player.";
  } else if (active && !cardSent) {
    hint = "Gambero: send a collectible card to another player with Mail.";
  }
  return { active, mailInstalled, cardSent, done, hint };
}

export async function markMailMissionInstalled(
  accountId: string,
): Promise<void> {
  const installed = await isAppInstalled(accountId, "mail");
  if (!installed) return;
  await pool.query(
    `INSERT INTO gambero_mail_mission (account_id, mail_installed)
     VALUES ($1, TRUE)
     ON CONFLICT (account_id) DO UPDATE
       SET mail_installed = TRUE`,
    [accountId],
  );
  await maybeCompleteMailMission(accountId);
}

export async function markMailMissionCardSent(
  client: PoolClient,
  accountId: string,
): Promise<void> {
  await client.query(
    `INSERT INTO gambero_mail_mission (account_id, mail_installed, card_sent)
     VALUES ($1, TRUE, TRUE)
     ON CONFLICT (account_id) DO UPDATE
       SET mail_installed = TRUE, card_sent = TRUE`,
    [accountId],
  );
}

export async function maybeCompleteMailMission(
  accountId: string,
): Promise<void> {
  const mission = await readMailMission(accountId);
  if (!mission.mailInstalled || !mission.cardSent || mission.done) {
    if (mission.mailInstalled && mission.cardSent) {
      await pool.query(
        `UPDATE gambero_mail_mission
         SET completed_at = COALESCE(completed_at, now())
         WHERE account_id = $1`,
        [accountId],
      );
    }
    return;
  }
  await pool.query(
    `UPDATE gambero_mail_mission
     SET completed_at = now()
     WHERE account_id = $1 AND completed_at IS NULL`,
    [accountId],
  );
  try {
    await deliverGamberoBody(
      accountId,
      "Mail is how you send a card, money, or data to another player. Nice work.",
    );
  } catch {
    /* chat is best-effort */
  }
}

export async function offerMailMissionIfReady(
  accountId: string,
): Promise<void> {
  const { rows } = await pool.query<{ step: string }>(
    `SELECT step FROM gambero_onboarding WHERE account_id = $1`,
    [accountId],
  );
  if (rows[0]?.step !== "done") return;
  const mission = await readMailMission(accountId);
  if (mission.done) return;
  await pool.query(
    `INSERT INTO gambero_mail_mission (account_id)
     VALUES ($1)
     ON CONFLICT DO NOTHING`,
    [accountId],
  );
}

import { randomInt } from "node:crypto";
import type { PoolClient } from "pg";
import {
  CASYNO_APP_ID,
  CASYNO_JACKPOT_BET_VOLUME,
  CASYNO_JACKPOT_SHARE,
  CASYNO_JACKPOT_SYMBOL,
  CASYNO_JACKPOT_UNITS_PER_MONEY,
  CASYNO_LOSING_REEL_COUNT,
  CASYNO_MAX_BET,
  CASYNO_MIN_BET,
  CASYNO_WINS,
  CASYNO_WIN_TABLE_SPINS,
  casynoJackpotContributionUnits,
  casynoNewsArticle,
  casynoNormalReturn,
  casynoOutcomeForRoll,
  casynoReelsFor,
  isValidCasynoBet,
  type CasynoJackpotWinner,
  type CasynoSpinResponse,
  type CasynoStatusResponse,
  type GlobalNewsHeadline,
} from "@h4ck/shared";
import { getGlobalClock } from "../clock.js";
import { pool } from "../db/pool.js";
import { applyMoneyDelta } from "./ledger.js";
import { moneyLessThan } from "./moneySafe.js";
import { assertPoliceLockInactive } from "./police.js";
import { isAppInstalled } from "./store.js";

type Runner = Pick<PoolClient, "query">;

const UNITS = BigInt(CASYNO_JACKPOT_UNITS_PER_MONEY);

function casynoError(message: string, statusCode: number, code: string) {
  return Object.assign(new Error(message), { statusCode, code });
}

function wholeMoney(units: bigint): number {
  return Number(units / UNITS);
}

async function requireCasynoAccess(accountId: string): Promise<void> {
  if (!(await isAppInstalled(accountId, CASYNO_APP_ID))) {
    throw casynoError(
      "Install Casyno from the Store first",
      403,
      "NOT_INSTALLED",
    );
  }
  // Admin can unlock the app early, so the tutorial is checked here too.
  const { rows } = await pool.query<{ step: string }>(
    `SELECT step FROM gambero_onboarding WHERE account_id = $1`,
    [accountId],
  );
  if (rows[0]?.step !== "done") {
    throw casynoError(
      "Finish the Gambero tutorial to play Casyno",
      403,
      "TUTORIAL_REQUIRED",
    );
  }
}

async function loadLastWinner(
  db: Runner,
): Promise<(CasynoJackpotWinner & { id: string }) | null> {
  const { rows } = await db.query<{
    id: string;
    nick: string;
    amount: string;
    won_at: Date;
  }>(
    `SELECT w.id::text, u.nick, w.amount::text, w.won_at
     FROM casyno_jackpot_wins w
     JOIN accounts a ON a.id = w.account_id
       AND a.is_npc = FALSE
       AND a.anonymized_at IS NULL
     JOIN userfaces_profiles u ON u.account_id = w.account_id
     ORDER BY w.id DESC
     LIMIT 1`,
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    name: row.nick,
    amount: Number(row.amount),
    wonAt: row.won_at.toISOString(),
  };
}

async function publicLastWinner(
  db: Runner,
): Promise<CasynoJackpotWinner | null> {
  const winner = await loadLastWinner(db);
  if (!winner) return null;
  return { name: winner.name, amount: winner.amount, wonAt: winner.wonAt };
}

export async function getCasynoNewsHeadline(): Promise<GlobalNewsHeadline | null> {
  const winner = await loadLastWinner(pool);
  if (!winner) return null;
  const day = getGlobalClock(new Date(winner.wonAt)).gameDayUtc;
  return {
    id: `casyno-jackpot-${winner.id}`,
    kind: "jackpot",
    ...casynoNewsArticle(winner.name, winner.amount, day),
    nationIds: [],
  };
}

export async function getCasynoStatus(
  accountId: string,
): Promise<CasynoStatusResponse> {
  await requireCasynoAccess(accountId);
  const { rows } = await pool.query<{ money: string; units: string }>(
    `SELECT ps.money::text AS money,
            COALESCE((SELECT jackpot_units FROM casyno_jackpot WHERE id = 1), 0)::text AS units
     FROM player_state ps
     WHERE ps.account_id = $1`,
    [accountId],
  );
  const row = rows[0];
  if (!row) throw casynoError("Player state missing", 500, "NO_STATE");
  return {
    money: Number(row.money),
    jackpot: wholeMoney(BigInt(row.units)),
    lastWinner: await publicLastWinner(pool),
    rules: {
      minBet: CASYNO_MIN_BET,
      maxBet: CASYNO_MAX_BET,
      winTableSpins: CASYNO_WIN_TABLE_SPINS,
      wins: [...CASYNO_WINS],
      jackpotSymbol: CASYNO_JACKPOT_SYMBOL,
      jackpotBetVolume: CASYNO_JACKPOT_BET_VOLUME,
      normalReturn: casynoNormalReturn(),
      jackpotShare: CASYNO_JACKPOT_SHARE,
    },
  };
}

/** `roll` is only passed by tests. The route never forwards client input. */
export async function spinCasyno(
  accountId: string,
  bet: number,
  roll?: number,
): Promise<CasynoSpinResponse> {
  if (!isValidCasynoBet(bet)) {
    throw casynoError(
      `Bet a whole amount from ${CASYNO_MIN_BET.toLocaleString("en-US")} to ${CASYNO_MAX_BET.toLocaleString("en-US")}`,
      400,
      "INVALID_BET",
    );
  }
  await requireCasynoAccess(accountId);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: stateRows } = await client.query<{
      money: string;
      police_lock_until: Date | null;
    }>(
      `SELECT money::text, police_lock_until FROM player_state
       WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    const state = stateRows[0];
    if (!state) throw casynoError("Player state missing", 500, "NO_STATE");
    assertPoliceLockInactive(state.police_lock_until);
    if (moneyLessThan(state.money, bet)) {
      throw casynoError("Not enough money for this bet", 400, "NO_FUNDS");
    }

    const outcome = casynoOutcomeForRoll(
      bet,
      roll ?? randomInt(CASYNO_JACKPOT_BET_VOLUME),
    );

    let { balanceAfter } = await applyMoneyDelta(
      client,
      accountId,
      -bet,
      "casyno_bet",
      "Casyno spin",
      { silent: true },
    );

    const { rows: jackpotRows } = await client.query<{ units: string }>(
      `INSERT INTO casyno_jackpot (id, jackpot_units) VALUES (1, $1)
       ON CONFLICT (id) DO UPDATE
         SET jackpot_units = casyno_jackpot.jackpot_units + EXCLUDED.jackpot_units,
             updated_at = now()
       RETURNING jackpot_units::text AS units`,
      [casynoJackpotContributionUnits(bet)],
    );
    let units = BigInt(jackpotRows[0]!.units);

    let payout = 0;
    let multiplier = 0;
    let payoutLedgerId: string | null = null;
    if (outcome.kind === "jackpot") {
      payout = wholeMoney(units);
      units = 0n;
      await client.query(
        `UPDATE casyno_jackpot SET jackpot_units = 0, updated_at = now() WHERE id = 1`,
      );
      await client.query(
        `INSERT INTO casyno_jackpot_wins (account_id, bet, amount) VALUES ($1, $2, $3)`,
        [accountId, bet, payout],
      );
      const paid = await applyMoneyDelta(
        client,
        accountId,
        payout,
        "casyno_jackpot",
        "Casyno jackpot won",
      );
      balanceAfter = paid.balanceAfter;
      payoutLedgerId = paid.ledgerId;
    } else if (outcome.kind === "win") {
      multiplier = outcome.win.multiplier;
      payout = bet * multiplier;
      const paid = await applyMoneyDelta(
        client,
        accountId,
        payout,
        "casyno_win",
        `Casyno win, ${multiplier} times the bet`,
        { silent: true },
      );
      balanceAfter = paid.balanceAfter;
      payoutLedgerId = paid.ledgerId;
    }
    if (payoutLedgerId) {
      // Both rows share the transaction time. One millisecond keeps the
      // payout after the bet in the MoneyBank list and chart.
      await client.query(
        `UPDATE money_ledger SET created_at = created_at + interval '1 millisecond'
         WHERE id = $1`,
        [payoutLedgerId],
      );
    }

    const lastWinner = await publicLastWinner(client);
    await client.query("COMMIT");
    return {
      bet,
      outcome: outcome.kind,
      multiplier,
      payout,
      reels: casynoReelsFor(outcome, randomInt(CASYNO_LOSING_REEL_COUNT)),
      money: balanceAfter,
      jackpot: wholeMoney(units),
      lastWinner,
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

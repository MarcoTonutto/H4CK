/** Casyno smoke: tutorial gate, bets, silent ledger, shared jackpot, news. */
import "dotenv/config";
import assert from "node:assert/strict";
import {
  CASYNO_ROLL_RANGE,
  CASYNO_WINS,
  casynoJackpotContributionUnits,
  casynoOutcomeForRoll,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { getCasynoStatus, spinCasyno } from "../economy/casyno.js";
import { getGlobalNews23Status } from "../economy/globalnews23.js";
import { listLedger } from "../economy/ledger.js";
import { getStoreStatus, installStoreApp } from "../economy/store.js";
import { markGamberoTutorialDone } from "./gamberoUnlock.js";

function rollFor(
  match: (outcome: ReturnType<typeof casynoOutcomeForRoll>) => boolean,
): number {
  for (let roll = 0; roll < CASYNO_ROLL_RANGE; roll += 1) {
    if (match(casynoOutcomeForRoll(roll))) return roll;
  }
  throw new Error("Casyno roll not found");
}

const LOSS = rollFor((outcome) => outcome.kind === "loss");
const winRoll = (multiplier: number) =>
  rollFor(
    (outcome) =>
      outcome.kind === "win" && outcome.win.multiplier === multiplier,
  );
const JACKPOT = rollFor((outcome) => outcome.kind === "jackpot");

const created: string[] = [];

async function makeAccount(tag: string) {
  const stamp = `${Date.now()}`.slice(-8);
  const nick = `casyno_${tag}_${stamp}`;
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash) VALUES ($1, 'x') RETURNING id`,
    [`${nick}@example.com`],
  );
  const id = rows[0]!.id;
  created.push(id);
  await pool.query(
    `INSERT INTO player_state (account_id, money, active_job_id) VALUES ($1, 100000, 'accountant')`,
    [id],
  );
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio) VALUES ($1, $2, $2, '')`,
    [id, nick],
  );
  await pool.query(`INSERT INTO gambero_onboarding (account_id) VALUES ($1)`, [
    id,
  ]);
  return { id, nick };
}

async function alerts(id: string): Promise<string[]> {
  const { rows } = await pool.query<{ body: string }>(
    `SELECT body FROM os_notifications WHERE account_id = $1`,
    [id],
  );
  return rows.map((r) => r.body);
}

async function units(): Promise<number> {
  const { rows } = await pool.query<{ u: string }>(
    `SELECT jackpot_units::text AS u FROM casyno_jackpot WHERE id = 1`,
  );
  return Number(rows[0]!.u);
}

async function main() {
  const saved = await units();
  try {
    await pool.query(
      `UPDATE casyno_jackpot SET jackpot_units = 0 WHERE id = 1`,
    );
    const a = await makeAccount("a");
    const b = await makeAccount("b");

    const listing = (await getStoreStatus(a.id)).catalog.find(
      (c) => c.listing.id === "casyno",
    );
    assert.equal(listing?.locked, true);
    await assert.rejects(installStoreApp(a.id, "casyno"), /tutorial/);
    await assert.rejects(spinCasyno(a.id, 100), /Install Casyno/);

    await pool.query(
      `INSERT INTO installed_apps (account_id, app_id) VALUES ($1, 'casyno')`,
      [b.id],
    );
    await assert.rejects(spinCasyno(b.id, 100), /tutorial/);

    await markGamberoTutorialDone(a.id);
    await markGamberoTutorialDone(b.id);
    assert.equal((await installStoreApp(a.id, "casyno")).paid, 0);
    await installStoreApp(b.id, "globalnews23");

    for (const bad of [99, 1_000_001, 100.5]) {
      await assert.rejects(spinCasyno(a.id, bad), /whole amount/);
    }
    await assert.rejects(spinCasyno(a.id, 100_001), /Not enough money/);
    assert.equal(await units(), 0);

    const { rules } = await getCasynoStatus(a.id);
    assert.equal(rules.normalReturn, 292 / 300);
    assert.equal(rules.jackpotOneIn, 100_000);
    assert.equal(rules.wins.length, 5);

    const loss = await spinCasyno(a.id, 1_000, LOSS);
    assert.equal(loss.outcome, "loss");
    assert.equal(loss.money, 99_000, "no Accountant discount on bets");
    assert.equal(loss.jackpot, 750);

    const win = await spinCasyno(a.id, 1_000, winRoll(3));
    assert.equal(win.payout, 3_000);
    assert.equal(win.money, 101_000);
    assert.equal((await getCasynoStatus(b.id)).jackpot, 1_500, "shared jackpot");

    const big = await spinCasyno(b.id, 101, winRoll(300));
    assert.equal(big.payout, 30_300);
    assert.equal(big.money, 130_199);
    assert.equal(
      await units(),
      casynoJackpotContributionUnits(1_000) * 2 +
        casynoJackpotContributionUnits(101),
    );

    assert.deepEqual(
      (await listLedger(a.id)).map((r) => [r.kind, Number(r.amount)]),
      [
        ["casyno_win", 3_000],
        ["casyno_bet", -1_000],
        ["casyno_bet", -1_000],
      ],
    );
    const [paidRow, betRow] = await listLedger(a.id);
    assert.ok(paidRow!.created_at.getTime() > betRow!.created_at.getTime());
    assert.deepEqual(await alerts(a.id), []);

    const jackpot = await spinCasyno(a.id, 200, JACKPOT);
    assert.equal(jackpot.outcome, "jackpot");
    assert.equal(jackpot.payout, 1_725);
    assert.equal(jackpot.money, 102_525);
    assert.equal(await units(), 0);
    const seen = await getCasynoStatus(b.id);
    assert.equal(seen.lastWinner?.name, a.nick);
    assert.equal(seen.lastWinner?.amount, 1_725);
    const sent = await alerts(a.id);
    assert.equal(sent.length, 1);
    assert.match(sent[0]!, /Casyno jackpot/);

    const news = (await getGlobalNews23Status(b.id)).headlines[0]!;
    assert.equal(news.kind, "jackpot");
    assert.ok(news.title.includes(a.nick) && news.body.includes("1.725"));

    // Every prize: bet debited, prize credited, 75 percent to the jackpot.
    const c = await makeAccount("c");
    await markGamberoTutorialDone(c.id);
    await installStoreApp(c.id, "casyno");
    let wallet = 100_000;
    let pot = 0;
    for (const [multiplier, symbol] of [
      [3, "lemon"],
      [5, "cherry"],
      [12, "bell"],
      [50, "diamond"],
      [300, "seven"],
    ] as const) {
      const spin = await spinCasyno(c.id, 1_000, winRoll(multiplier));
      wallet += 1_000 * multiplier - 1_000;
      pot += 750;
      assert.deepEqual(spin.reels, [symbol, symbol, symbol]);
      assert.equal(spin.payout, 1_000 * multiplier);
      assert.equal(spin.money, wallet);
      assert.equal(spin.jackpot, pot);
    }
    assert.equal(CASYNO_WINS.length, 5);
    const rows = await listLedger(c.id);
    assert.equal(rows.length, 10);
    assert.equal(
      100_000 + rows.reduce((sum, r) => sum + Number(r.amount), 0),
      wallet,
    );
    assert.equal((await getCasynoStatus(c.id)).money, wallet);

    await pool.query(
      `UPDATE player_state SET money = 1000 WHERE account_id = $1`,
      [b.id],
    );
    const race = await Promise.allSettled([
      spinCasyno(b.id, 1_000, LOSS),
      spinCasyno(b.id, 1_000, LOSS),
    ]);
    assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);

    await pool.query(
      `UPDATE player_state SET police_lock_until = now() + interval '1 hour' WHERE account_id = $1`,
      [a.id],
    );
    await assert.rejects(spinCasyno(a.id, 100), /Police lock/);

    await pool.query(
      `UPDATE accounts SET anonymized_at = now() WHERE id = $1`,
      [a.id],
    );
    assert.notEqual((await getCasynoStatus(b.id)).lastWinner?.name, a.nick);
    assert.notEqual(
      (await getGlobalNews23Status(b.id)).headlines[0]!.id,
      news.id,
    );

    console.log("casyno smoke ok");
  } finally {
    await pool.query(`DELETE FROM accounts WHERE id = ANY($1::uuid[])`, [
      created,
    ]);
    await pool.query(
      `UPDATE casyno_jackpot SET jackpot_units = $1 WHERE id = 1`,
      [saved],
    );
  }
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

/**
 * Casyno: one slot machine with a jackpot shared by every player.
 */

import { formatMoney } from "./format-number.js";

export const CASYNO_APP_ID = "casyno" as const;
export const CASYNO_PRICE = 0;

export const CASYNO_MIN_BET = 100;
export const CASYNO_MAX_BET = 1_000_000;

export const CASYNO_SYMBOLS = [
  "lemon",
  "cherry",
  "bell",
  "diamond",
  "seven",
  "crown",
] as const;
export type CasynoSymbol = (typeof CASYNO_SYMBOLS)[number];
export type CasynoReels = [CasynoSymbol, CasynoSymbol, CasynoSymbol];

export const CASYNO_JACKPOT_SYMBOL: CasynoSymbol = "crown";

export interface CasynoWin {
  symbol: CasynoSymbol;
  /** Total paid back, bet included. */
  multiplier: number;
  /** On average one win in this many spins, at every bet. */
  oneIn: number;
}

export const CASYNO_WINS: readonly CasynoWin[] = [
  { symbol: "lemon", multiplier: 2, oneIn: 5 },
  { symbol: "cherry", multiplier: 5, oneIn: 20 },
  { symbol: "bell", multiplier: 20, oneIn: 125 },
  { symbol: "diamond", multiplier: 100, oneIn: 1_250 },
  { symbol: "seven", multiplier: 500, oneIn: 5_000 },
];

/** On average one jackpot in this many spins, at every bet. */
export const CASYNO_JACKPOT_ONE_IN = 100_000;

/** Size of one draw. Every frequency above divides it exactly. */
export const CASYNO_ROLL_RANGE = 100_000;

/** Share of what is left after normal wins. The rest leaves the game. */
export const CASYNO_JACKPOT_SHARE = 0.75;

/** The jackpot is stored in ten-thousandths so every contribution stays exact. */
export const CASYNO_JACKPOT_UNITS_PER_MONEY = 10_000;

function rollsFor(oneIn: number): number {
  return CASYNO_ROLL_RANGE / oneIn;
}

function paidPerRollRange(): number {
  return CASYNO_WINS.reduce(
    (sum, win) => sum + win.multiplier * rollsFor(win.oneIn),
    0,
  );
}

/** Average share of bets paid back by normal wins. */
export function casynoNormalReturn(): number {
  return paidPerRollRange() / CASYNO_ROLL_RANGE;
}

export function casynoJackpotContributionUnits(bet: number): number {
  const left = CASYNO_ROLL_RANGE - paidPerRollRange();
  const sharePercent = Math.round(CASYNO_JACKPOT_SHARE * 100);
  return Math.round(
    (bet * left * sharePercent * CASYNO_JACKPOT_UNITS_PER_MONEY) /
      (CASYNO_ROLL_RANGE * 100),
  );
}

export function isValidCasynoBet(bet: unknown): bet is number {
  return (
    typeof bet === "number" &&
    Number.isInteger(bet) &&
    bet >= CASYNO_MIN_BET &&
    bet <= CASYNO_MAX_BET
  );
}

export type CasynoOutcome =
  { kind: "jackpot" } | { kind: "win"; win: CasynoWin } | { kind: "loss" };

/**
 * One draw in [0, CASYNO_ROLL_RANGE). The jackpot slice comes out of the
 * losing spins, so normal wins keep their frequency.
 */
export function casynoOutcomeForRoll(roll: number): CasynoOutcome {
  if (roll < rollsFor(CASYNO_JACKPOT_ONE_IN)) return { kind: "jackpot" };
  let edge = CASYNO_ROLL_RANGE;
  for (const win of CASYNO_WINS) {
    edge -= rollsFor(win.oneIn);
    if (roll >= edge) return { kind: "win", win };
  }
  return { kind: "loss" };
}

const LOSING_REELS: CasynoReels[] = CASYNO_SYMBOLS.flatMap((a) =>
  CASYNO_SYMBOLS.flatMap((b) =>
    CASYNO_SYMBOLS.filter((c) => !(a === b && b === c)).map(
      (c): CasynoReels => [a, b, c],
    ),
  ),
);

export const CASYNO_LOSING_REEL_COUNT = LOSING_REELS.length;

export function casynoReelsFor(
  outcome: CasynoOutcome,
  losingIndex: number,
): CasynoReels {
  if (outcome.kind === "loss") {
    return LOSING_REELS[losingIndex % LOSING_REELS.length]!;
  }
  const symbol =
    outcome.kind === "jackpot" ? CASYNO_JACKPOT_SYMBOL : outcome.win.symbol;
  return [symbol, symbol, symbol];
}

export function casynoNewsArticle(
  winnerName: string,
  amount: number,
  dayUtc: string,
): { title: string; body: string } {
  const money = formatMoney(amount);
  return {
    title: `${winnerName} wins the Casyno jackpot`,
    body: `On ${dayUtc}, ${winnerName} lined up three crowns on the Casyno slot machine and took the whole jackpot: ${money} money. The jackpot, fed by the bets of every player, started again from zero.`,
  };
}

export interface CasynoJackpotWinner {
  name: string;
  amount: number;
  wonAt: string;
}

export interface CasynoRules {
  minBet: number;
  maxBet: number;
  wins: CasynoWin[];
  jackpotSymbol: CasynoSymbol;
  jackpotOneIn: number;
  normalReturn: number;
  jackpotShare: number;
}

export interface CasynoStatusResponse {
  money: number;
  jackpot: number;
  lastWinner: CasynoJackpotWinner | null;
  rules: CasynoRules;
}

export interface CasynoSpinRequest {
  bet: number;
}

export interface CasynoSpinResponse {
  bet: number;
  outcome: CasynoOutcome["kind"];
  multiplier: number;
  payout: number;
  reels: CasynoReels;
  money: number;
  jackpot: number;
  lastWinner: CasynoJackpotWinner | null;
}

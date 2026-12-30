/**
 * Casyno: one slot machine with a jackpot shared by every player.
 */

export const CASYNO_APP_ID = "casyno" as const;
export const CASYNO_PRICE = 0;

export const CASYNO_MIN_BET = 100;
export const CASYNO_MAX_BET = 1_000_000;

/** Normal win frequencies are counted out of this many spins. */
export const CASYNO_WIN_TABLE_SPINS = 5_000;

export const CASYNO_SYMBOLS = [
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
  /** Average wins out of CASYNO_WIN_TABLE_SPINS spins. */
  spins: number;
}

export const CASYNO_WINS: readonly CasynoWin[] = [
  { symbol: "cherry", multiplier: 5, spins: 300 },
  { symbol: "bell", multiplier: 20, spins: 75 },
  { symbol: "diamond", multiplier: 100, spins: 10 },
  { symbol: "seven", multiplier: 500, spins: 1 },
];

/** On average one jackpot for this much money bet in total. */
export const CASYNO_JACKPOT_BET_VOLUME = 1_000_000_000;

/** Share of what is left after normal wins. The rest leaves the game. */
export const CASYNO_JACKPOT_SHARE = 0.75;

/** The jackpot is stored in thousandths so every contribution stays exact. */
export const CASYNO_JACKPOT_UNITS_PER_MONEY = 1_000;

/** Average share of bets paid back by normal wins. */
export function casynoNormalReturn(): number {
  const paid = CASYNO_WINS.reduce(
    (sum, win) => sum + win.multiplier * win.spins,
    0,
  );
  return paid / CASYNO_WIN_TABLE_SPINS;
}

export function casynoJackpotContributionUnits(bet: number): number {
  const paid = CASYNO_WINS.reduce(
    (sum, win) => sum + win.multiplier * win.spins,
    0,
  );
  const left = CASYNO_WIN_TABLE_SPINS - paid;
  const sharePercent = Math.round(CASYNO_JACKPOT_SHARE * 100);
  return Math.round(
    (bet * left * sharePercent * CASYNO_JACKPOT_UNITS_PER_MONEY) /
      (CASYNO_WIN_TABLE_SPINS * 100),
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

/** "1 in N" jackpot odds for one spin at this bet. */
export function casynoJackpotOneIn(bet: number, betVolume: number): number {
  return Math.round(betVolume / bet);
}

export type CasynoOutcome =
  { kind: "jackpot" } | { kind: "win"; win: CasynoWin } | { kind: "loss" };

/**
 * One draw in [0, CASYNO_JACKPOT_BET_VOLUME). The jackpot slice comes out of
 * the losing spins, so normal wins keep their frequency at every bet.
 */
export function casynoOutcomeForRoll(bet: number, roll: number): CasynoOutcome {
  if (roll < bet) return { kind: "jackpot" };
  const scale = CASYNO_JACKPOT_BET_VOLUME / CASYNO_WIN_TABLE_SPINS;
  let edge = CASYNO_JACKPOT_BET_VOLUME;
  for (const win of CASYNO_WINS) {
    edge -= win.spins * scale;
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
  const money = amount.toLocaleString("en-US");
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
  winTableSpins: number;
  wins: CasynoWin[];
  jackpotSymbol: CasynoSymbol;
  jackpotBetVolume: number;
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

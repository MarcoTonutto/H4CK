import { useCallback, useEffect, useRef, useState } from "react";
import {
  CASYNO_SYMBOLS,
  casynoJackpotOneIn,
  type CasynoReels,
  type CasynoSpinResponse,
  type CasynoStatusResponse,
  type CasynoSymbol,
} from "@h4ck/shared";
import { fetchCasyno, spinCasyno } from "../api/client";
import { LoadingBlock } from "../components/Loading";
import { formatMoney } from "../lib/formatMoney";
import { CASYNO_SYMBOL_NAMES, CasynoSymbolArt } from "./CasynoSymbols";
import styles from "./Casyno.module.css";

interface Props {
  onClose: () => void;
}

const IDLE_REELS: CasynoReels = ["seven", "crown", "diamond"];
const REEL_STOP_MS = [700, 1000, 1300];
const REFRESH_MS = 15_000;

function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function neighbor(symbol: CasynoSymbol, offset: number): CasynoSymbol {
  const count = CASYNO_SYMBOLS.length;
  const index = CASYNO_SYMBOLS.indexOf(symbol);
  return CASYNO_SYMBOLS[(index + offset + count) % count]!;
}

function Reel({
  symbol,
  index,
  spinning,
}: {
  symbol: CasynoSymbol;
  index: number;
  spinning: boolean;
}) {
  const strip = CASYNO_SYMBOLS.map((_, i) =>
    neighbor(CASYNO_SYMBOLS[index]!, i),
  );
  return (
    <div
      className={styles.reel}
      role="img"
      aria-label={spinning ? "Spinning" : CASYNO_SYMBOL_NAMES[symbol]}
    >
      {spinning ? (
        <div className={styles.strip}>
          {[...strip, ...strip].map((item, i) => (
            <div key={i} className={styles.cell}>
              <CasynoSymbolArt symbol={item} />
            </div>
          ))}
        </div>
      ) : (
        <div className={styles.landed}>
          {[-1, 0, 1].map((offset) => (
            <div
              key={offset}
              className={styles.cell}
              data-side={offset === 0 ? undefined : "true"}
            >
              <CasynoSymbolArt symbol={neighbor(symbol, offset)} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Triple({ symbol }: { symbol: CasynoSymbol }) {
  return (
    <span
      className={styles.triple}
      role="img"
      aria-label={`Three ${CASYNO_SYMBOL_NAMES[symbol]} symbols`}
    >
      <CasynoSymbolArt symbol={symbol} />
      <CasynoSymbolArt symbol={symbol} />
      <CasynoSymbolArt symbol={symbol} />
    </span>
  );
}

function resultText(result: CasynoSpinResponse): string {
  if (result.outcome === "jackpot") {
    return `Jackpot! You won ${formatMoney(result.payout)}`;
  }
  if (result.outcome === "win") {
    return `You won ${formatMoney(result.payout)}, ${result.multiplier} times your bet`;
  }
  return "No win this time";
}

export function CasynoApp({ onClose }: Props) {
  const [data, setData] = useState<CasynoStatusResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [betText, setBetText] = useState("");
  const [reels, setReels] = useState<CasynoReels>(IDLE_REELS);
  const [stopped, setStopped] = useState(3);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<CasynoSpinResponse | null>(null);
  const busyRef = useRef(false);
  const spinCount = useRef(0);
  const alive = useRef(true);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const status = await fetchCasyno();
      setData(status);
      setBetText(String(status.rules.minBet));
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Could not load Casyno",
      );
    }
  }, []);

  const refresh = useCallback(async () => {
    const seen = spinCount.current;
    try {
      const status = await fetchCasyno();
      // A spin that started meanwhile carries fresher numbers.
      if (alive.current && !busyRef.current && seen === spinCount.current) {
        setData(status);
      }
    } catch {
      /* Keep the last known numbers. */
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
    };
  }, [load]);

  const loaded = data !== null;
  useEffect(() => {
    if (!loaded) return;
    const timer = window.setInterval(() => {
      if (!busyRef.current && !document.hidden) void refresh();
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [loaded, refresh]);

  const rules = data?.rules;
  const bet = /^\d+$/.test(betText) ? Number(betText) : NaN;
  const inRange =
    rules !== undefined && bet >= rules.minBet && bet <= rules.maxBet;
  const affordable = data !== null && inRange && bet <= data.money;

  let hint: string | null = null;
  if (data && rules && !busy) {
    if (data.money < rules.minBet) {
      hint = `You need at least ${formatMoney(rules.minBet)} to spin.`;
    } else if (!inRange) {
      hint = `Enter a whole bet from ${formatMoney(rules.minBet)} to ${formatMoney(rules.maxBet)}.`;
    } else if (!affordable) {
      hint = "You do not have enough money for this bet.";
    }
  }

  function setBet(value: number) {
    if (!rules) return;
    const clamped = Math.min(
      rules.maxBet,
      Math.max(rules.minBet, Math.floor(value)),
    );
    setBetText(String(clamped));
    setError(null);
  }

  async function spin() {
    if (!data || !affordable || busyRef.current) return;
    busyRef.current = true;
    spinCount.current += 1;
    setBusy(true);
    setError(null);
    setResult(null);
    setStopped(0);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const started = Date.now();
    try {
      const next = await spinCasyno(bet);
      setReels(next.reels);
      setData((prev) => (prev ? { ...prev, money: prev.money - bet } : prev));
      if (!calm) {
        for (let i = 0; i < REEL_STOP_MS.length; i += 1) {
          await wait(Math.max(0, REEL_STOP_MS[i]! - (Date.now() - started)));
          setStopped(i + 1);
        }
      }
      setData((prev) =>
        prev
          ? {
              ...prev,
              money: next.money,
              jackpot: next.jackpot,
              lastWinner: next.lastWinner,
            }
          : prev,
      );
      setResult(next);
      busyRef.current = false;
    } catch (err) {
      busyRef.current = false;
      setError(err instanceof Error ? err.message : "Could not spin");
      void refresh();
    } finally {
      setStopped(3);
      setBusy(false);
    }
  }

  const chips: number[] = [];
  if (rules) {
    for (let value = rules.minBet; value <= rules.maxBet; value *= 10) {
      chips.push(value);
    }
  }
  const shownBet = inRange ? bet : (rules?.minBet ?? 0);
  const outcome = busy ? "spinning" : (result?.outcome ?? "idle");

  return (
    <div
      className={styles.shell}
      data-app="casyno"
      role="dialog"
      aria-modal="true"
      aria-label="Casyno"
    >
      <header className={styles.header}>
        <button type="button" className={styles.home} onClick={onClose}>
          Home
        </button>
        <h1 className={styles.title}>Casyno</h1>
        <div className={styles.wallet}>
          <span>Wallet</span>
          <strong data-testid="casyno-wallet">
            {data ? formatMoney(data.money) : ""}
          </strong>
        </div>
      </header>

      <main className={styles.body}>
        {!data && !loadError ? (
          <LoadingBlock label="Opening Casyno" size={18} />
        ) : null}
        {loadError ? (
          <div className={styles.panel}>
            <p className={styles.error} role="alert">
              {loadError}
            </p>
            <button
              type="button"
              className={styles.step}
              onClick={() => void load()}
            >
              Try again
            </button>
          </div>
        ) : null}

        {data && rules ? (
          <>
            <section className={styles.cabinet} data-outcome={outcome}>
              <div className={styles.marquee}>
                <p className={styles.marqueeLabel}>Shared jackpot</p>
                <p className={styles.jackpot} data-testid="casyno-jackpot">
                  {formatMoney(data.jackpot)}
                </p>
              </div>

              <div className={styles.window}>
                {reels.map((symbol, i) => (
                  <Reel
                    key={i}
                    symbol={symbol}
                    index={i}
                    spinning={i >= stopped}
                  />
                ))}
              </div>

              <p className={styles.result} role="status" aria-live="polite">
                {busy
                  ? "Spinning"
                  : result
                    ? resultText(result)
                    : "Place your bet and spin"}
              </p>

              <div className={styles.controls}>
                <label className={styles.betLabel} htmlFor="casyno-bet">
                  Bet
                </label>
                <div className={styles.betRow}>
                  <button
                    type="button"
                    className={styles.step}
                    disabled={busy || bet <= rules.minBet}
                    onClick={() => setBet(Number.isFinite(bet) ? bet / 2 : 0)}
                  >
                    Halve
                  </button>
                  <input
                    id="casyno-bet"
                    className={styles.betInput}
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    enterKeyHint="done"
                    value={betText}
                    disabled={busy}
                    aria-invalid={!busy && !affordable}
                    aria-describedby="casyno-bet-note"
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => {
                      setBetText(e.target.value.replace(/[,\s]/g, ""));
                      setError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                    }}
                  />
                  <button
                    type="button"
                    className={styles.step}
                    disabled={busy || bet >= rules.maxBet}
                    onClick={() => setBet(Number.isFinite(bet) ? bet * 2 : 0)}
                  >
                    Double
                  </button>
                </div>
                <div
                  className={styles.chips}
                  role="group"
                  aria-label="Quick bets"
                >
                  {chips.map((value) => (
                    <button
                      key={value}
                      type="button"
                      className={styles.chip}
                      aria-pressed={bet === value}
                      disabled={busy}
                      onClick={() => setBet(value)}
                    >
                      {formatMoney(value)}
                    </button>
                  ))}
                </div>
                <p
                  id="casyno-bet-note"
                  className={error || hint ? styles.error : styles.odds}
                >
                  {error ??
                    hint ??
                    `Jackpot chance: 1 in ${formatMoney(
                      casynoJackpotOneIn(bet, rules.jackpotBetVolume),
                    )}`}
                </p>
                <button
                  type="button"
                  className={styles.spin}
                  disabled={busy || !affordable}
                  onClick={() => void spin()}
                >
                  Spin
                </button>
              </div>
            </section>

            <section
              className={styles.panel}
              aria-label="Latest jackpot winner"
            >
              <h2>Latest jackpot winner</h2>
              {data.lastWinner ? (
                <div className={styles.winner}>
                  <span className={styles.winnerCrown}>
                    <CasynoSymbolArt symbol={rules.jackpotSymbol} />
                  </span>
                  <div>
                    <strong>{data.lastWinner.name}</strong>
                    <span>
                      Won {formatMoney(data.lastWinner.amount)} on{" "}
                      {data.lastWinner.wonAt.slice(0, 10)}
                    </span>
                  </div>
                </div>
              ) : (
                <p>Nobody has won the jackpot yet.</p>
              )}
            </section>

            <section className={styles.panel} aria-label="Prizes">
              <h2>Prizes for a bet of {formatMoney(shownBet)}</h2>
              <ul className={styles.prizes}>
                <li data-jackpot="true">
                  <Triple symbol={rules.jackpotSymbol} />
                  <span className={styles.prizeText}>
                    <strong>Whole jackpot</strong>
                    <span>
                      1 in{" "}
                      {formatMoney(
                        casynoJackpotOneIn(shownBet, rules.jackpotBetVolume),
                      )}
                    </span>
                  </span>
                </li>
                {[...rules.wins].reverse().map((win) => (
                  <li key={win.symbol}>
                    <Triple symbol={win.symbol} />
                    <span className={styles.prizeText}>
                      <strong>{formatMoney(shownBet * win.multiplier)}</strong>
                      <span>
                        {win.multiplier} times the bet. {formatMoney(win.spins)}{" "}
                        in {formatMoney(rules.winTableSpins)} spins
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            <section className={styles.panel} aria-label="How it works">
              <h2>How it works</h2>
              <p>
                Prizes are the total you get back, bet included. On average
                normal wins pay back {Math.round(rules.normalReturn * 100)} for
                every 100 bet.
              </p>
              <p>
                Of the rest, {Math.round(rules.jackpotShare * 100)} percent
                feeds the jackpot shared by all players and{" "}
                {Math.round((1 - rules.jackpotShare) * 100)} percent leaves the
                game. A bigger bet gives a bigger chance at the jackpot.
              </p>
              <p>
                The jackpot winner is shown here and in GlobalNews23. Every spin
                is listed in MoneyBank.
              </p>
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}

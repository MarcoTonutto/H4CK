import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  FIGA_ARENA_WIDTH,
  FIGA_FIGHTER_HALF,
  FIGA_MAX_LEVEL,
  FIGA_TICK_HZ,
  createFigaFight,
  figaMulberry32,
  figaPointsForLevel,
  figaSpeedBonusPoints,
  stepFigaFight,
  type FigaFightScoreBreakdown,
  type FigaFightState,
  type FigaInputEvent,
  type FigaStatusResponse,
  type FigaTickInput,
} from "@h4ck/shared";
import {
  fetchFiga,
  markFigaTutorialSeen,
  publishFigaScore,
  startFigaRun,
  submitFigaRun,
  unpublishFigaScore,
} from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./Figa.module.css";

interface Props {
  onClose: () => void;
}

type Screen = "hub" | "fight" | "round" | "result";

interface HeldButtons {
  left: boolean;
  right: boolean;
  attack: boolean;
}

const EMPTY_INPUT: FigaTickInput = {
  left: false,
  right: false,
  attack: false,
};

function sameInput(a: FigaTickInput, b: FigaTickInput): boolean {
  return a.left === b.left && a.right === b.right && a.attack === b.attack;
}

function drawFight(
  canvas: HTMLCanvasElement,
  state: FigaFightState,
  scoreSoFar: number,
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const scale = w / FIGA_ARENA_WIDTH;
  const groundY = h * 0.72;

  ctx.clearRect(0, 0, w, h);
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, "#1a2740");
  grad.addColorStop(1, "#0c1320");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = "#243552";
  ctx.fillRect(0, groundY, w, h - groundY);
  ctx.strokeStyle = "#f0b446";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, groundY);
  ctx.lineTo(w, groundY);
  ctx.stroke();

  const drawFighter = (
    f: FigaFightState["player"],
    color: string,
    label: string,
  ) => {
    const x = f.x * scale;
    const bodyW = FIGA_FIGHTER_HALF * 2 * scale;
    const bodyH = bodyW * 1.7;
    const top = groundY - bodyH;
    ctx.fillStyle = color;
    ctx.fillRect(x - bodyW / 2, top, bodyW, bodyH);
    ctx.beginPath();
    ctx.arc(x, top - bodyW * 0.35, bodyW * 0.42, 0, Math.PI * 2);
    ctx.fill();

    if (f.phase.kind === "startup" || f.phase.kind === "active") {
      const reach =
        (FIGA_FIGHTER_HALF + 18) * scale * (f.facing === "right" ? 1 : -1);
      ctx.strokeStyle =
        f.phase.kind === "active" ? "#ffe08a" : "rgb(255 255 255 / 35%)";
      ctx.lineWidth = f.phase.kind === "active" ? 5 : 3;
      ctx.beginPath();
      ctx.moveTo(x, top + bodyH * 0.35);
      ctx.lineTo(x + reach, top + bodyH * 0.28);
      ctx.stroke();
    }

    ctx.fillStyle = "#d7e3f3";
    ctx.font = `600 ${Math.max(11, Math.floor(w * 0.035))}px sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(label, x, top - bodyW * 0.95);
  };

  drawFighter(state.player, "#40c4b0", "You");
  drawFighter(state.enemy, "#dc6048", `Lv ${state.level}`);

  ctx.fillStyle = "#f0b446";
  ctx.font = `700 ${Math.max(12, Math.floor(w * 0.04))}px sans-serif`;
  ctx.textAlign = "left";
  ctx.fillText(`Score ${scoreSoFar}`, 12, 22);
  ctx.textAlign = "right";
  ctx.fillText(`Fight ${state.level}`, w - 12, 22);

  if (state.winner) {
    ctx.fillStyle = "rgb(8 12 20 / 45%)";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = state.winner === "player" ? "#7dffb2" : "#ffb4a4";
    ctx.textAlign = "center";
    ctx.font = `800 ${Math.max(18, Math.floor(w * 0.07))}px sans-serif`;
    ctx.fillText(
      state.winner === "player" ? "WIN" : "DOWN",
      w / 2,
      h * 0.42,
    );
  }
}

export function FigaApp({ onClose }: Props) {
  const [status, setStatus] = useState<FigaStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [screen, setScreen] = useState<Screen>("hub");
  const [paused, setPaused] = useState(false);
  const [resultScore, setResultScore] = useState(0);
  const [resultLevels, setResultLevels] = useState(0);
  const [resultBest, setResultBest] = useState(0);
  const [resultPersonalBest, setResultPersonalBest] = useState(false);
  const [resultFights, setResultFights] = useState<FigaFightScoreBreakdown[]>(
    [],
  );
  const [roundSummary, setRoundSummary] =
    useState<FigaFightScoreBreakdown | null>(null);
  const [runScoreUi, setRunScoreUi] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const heldRef = useRef<HeldButtons>({ ...EMPTY_INPUT });
  const [heldUi, setHeldUi] = useState<HeldButtons>({ ...EMPTY_INPUT });
  const runIdRef = useRef<string | null>(null);
  const seedRef = useRef(0);
  const fightLogsRef = useRef<FigaInputEvent[][]>([]);
  const currentLogRef = useRef<FigaInputEvent[]>([]);
  const lastRecordedRef = useRef<FigaTickInput>({ ...EMPTY_INPUT });
  const stateRef = useRef<FigaFightState | null>(null);
  const rngRef = useRef<() => number>(() => 0.5);
  const thinkingRef = useRef({ tick: 0 });
  const levelsClearedRef = useRef(0);
  const runScoreRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef(0);
  const accRef = useRef(0);
  const visibleRef = useRef(true);

  const reload = useCallback(async () => {
    const next = await fetchFiga();
    setStatus(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const next = await fetchFiga();
        if (!cancelled) setStatus(next);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    function onVis() {
      const visible = document.visibilityState === "visible";
      visibleRef.current = visible;
      if (!visible) setPaused(true);
    }
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const syncHeldUi = () => setHeldUi({ ...heldRef.current });

  const bindPad =
    (key: keyof HeldButtons) => (event: ReactPointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      heldRef.current[key] = true;
      syncHeldUi();
    };

  const unbindPad =
    (key: keyof HeldButtons) => (event: ReactPointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      heldRef.current[key] = false;
      syncHeldUi();
    };

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (screen !== "fight") return;
      if (e.repeat) return;
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
        e.preventDefault();
        heldRef.current.left = true;
        syncHeldUi();
      } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
        e.preventDefault();
        heldRef.current.right = true;
        syncHeldUi();
      } else if (
        e.key === " " ||
        e.key === "j" ||
        e.key === "J" ||
        e.key === "k" ||
        e.key === "K"
      ) {
        e.preventDefault();
        heldRef.current.attack = true;
        syncHeldUi();
      } else if (e.key === "p" || e.key === "P" || e.key === "Escape") {
        e.preventDefault();
        setPaused((p) => !p);
      }
    }
    function onKeyUp(e: KeyboardEvent) {
      if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
        heldRef.current.left = false;
        syncHeldUi();
      } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
        heldRef.current.right = false;
        syncHeldUi();
      } else if (
        e.key === " " ||
        e.key === "j" ||
        e.key === "J" ||
        e.key === "k" ||
        e.key === "K"
      ) {
        heldRef.current.attack = false;
        syncHeldUi();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [screen]);

  const beginFightLevel = useCallback((level: number, seed: number) => {
    const fightSeed = (seed ^ Math.imul(level, 0x9e3779b9)) >>> 0;
    rngRef.current = figaMulberry32(fightSeed);
    thinkingRef.current = { tick: 0 };
    stateRef.current = createFigaFight(fightSeed, level);
    currentLogRef.current = [];
    lastRecordedRef.current = { ...EMPTY_INPUT };
  }, []);

  const finishRun = useCallback(
    async (_levelsCleared: number) => {
      const runId = runIdRef.current;
      if (!runId) return;
      setBusy(true);
      setError(null);
      try {
        const submitLogs = fightLogsRef.current;
        if (submitLogs.length === 0) {
          throw new Error("Empty run");
        }
        const res = await submitFigaRun({
          runId,
          fightLogs: submitLogs,
        });
        setResultScore(res.score);
        setResultLevels(res.levelsCleared);
        setResultBest(res.bestScore);
        setResultPersonalBest(res.personalBest);
        setResultFights(res.fights);
        setRoundSummary(null);
        setScreen("result");
        await reload();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Submit failed");
        setScreen("hub");
      } finally {
        setBusy(false);
        runIdRef.current = null;
        if (rafRef.current != null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
      }
    },
    [reload],
  );

  const advanceOrEnd = useCallback(
    async (state: FigaFightState) => {
      if (state.winner === "player") {
        fightLogsRef.current.push(currentLogRef.current);
        currentLogRef.current = [];
        levelsClearedRef.current = state.level;
        const basePoints = figaPointsForLevel(state.level);
        const speedBonusPoints = figaSpeedBonusPoints(basePoints, state.tick);
        const totalPoints = basePoints + speedBonusPoints;
        runScoreRef.current += totalPoints;
        setRunScoreUi(runScoreRef.current);
        setRoundSummary({
          level: state.level,
          ticks: state.tick,
          basePoints,
          speedBonusPoints,
          totalPoints,
        });
        setScreen("round");
        return;
      }
      // Lost: keep the losing fight in the log for server validation.
      fightLogsRef.current.push(currentLogRef.current);
      currentLogRef.current = [];
      await finishRun(levelsClearedRef.current);
    },
    [finishRun],
  );

  function continueAfterRound() {
    const cleared = levelsClearedRef.current;
    const nextLevel = cleared + 1;
    if (nextLevel > FIGA_MAX_LEVEL) {
      void finishRun(cleared);
      return;
    }
    setRoundSummary(null);
    heldRef.current = { ...EMPTY_INPUT };
    setHeldUi({ ...EMPTY_INPUT });
    beginFightLevel(nextLevel, seedRef.current);
    setPaused(false);
    setScreen("fight");
  }

  useEffect(() => {
    if (screen !== "fight") {
      if (rafRef.current != null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const tickMs = 1000 / FIGA_TICK_HZ;
    lastTsRef.current = performance.now();
    accRef.current = 0;

    const loop = (ts: number) => {
      const canvas = canvasRef.current;
      const state = stateRef.current;
      if (!canvas || !state) {
        rafRef.current = requestAnimationFrame(loop);
        return;
      }

      // Keep canvas backing store sharp on mobile.
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const needW = Math.max(1, Math.floor(rect.width * dpr));
      const needH = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== needW || canvas.height !== needH) {
        canvas.width = needW;
        canvas.height = needH;
      }

      const dt = ts - lastTsRef.current;
      lastTsRef.current = ts;

      if (!paused && visibleRef.current && !state.winner) {
        accRef.current += dt;
        let guard = 0;
        while (accRef.current >= tickMs && guard < 5) {
          accRef.current -= tickMs;
          guard += 1;
          const input: FigaTickInput = { ...heldRef.current };
          if (!sameInput(input, lastRecordedRef.current)) {
            const log = currentLogRef.current;
            const prev = log[log.length - 1];
            if (prev && prev.tick === state.tick) {
              prev.left = input.left;
              prev.right = input.right;
              prev.attack = input.attack;
            } else {
              log.push({ tick: state.tick, ...input });
            }
            lastRecordedRef.current = { ...input };
          }
          stepFigaFight(state, input, rngRef.current, thinkingRef.current);
          if (state.winner) {
            drawFight(canvas, state, runScoreRef.current);
            window.setTimeout(() => {
              void advanceOrEnd(state);
            }, 650);
            break;
          }
        }
      }

      drawFight(canvas, state, runScoreRef.current);
      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, [screen, paused, advanceOrEnd]);

  async function onDismissTutorial() {
    setBusy(true);
    setError(null);
    try {
      await markFigaTutorialSeen();
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  async function onPlay() {
    setBusy(true);
    setError(null);
    try {
      const started = await startFigaRun();
      runIdRef.current = started.runId;
      seedRef.current = started.seed;
      fightLogsRef.current = [];
      levelsClearedRef.current = 0;
      runScoreRef.current = 0;
      setRunScoreUi(0);
      setRoundSummary(null);
      setResultFights([]);
      heldRef.current = { ...EMPTY_INPUT };
      syncHeldUi();
      beginFightLevel(1, started.seed);
      setPaused(false);
      setScreen("fight");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start");
    } finally {
      setBusy(false);
    }
  }

  async function onPublish() {
    setBusy(true);
    setError(null);
    try {
      await publishFigaScore();
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Publish failed");
    } finally {
      setBusy(false);
    }
  }

  async function onUnpublish() {
    setBusy(true);
    setError(null);
    try {
      await unpublishFigaScore();
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not hide score");
    } finally {
      setBusy(false);
    }
  }

  const phase = resolveLoadPhase({
    loading,
    error,
    settled: status != null || Boolean(error),
    isEmpty: false,
  });

  if (phase === "loading") {
    return (
      <div className={styles.shell} role="dialog" aria-modal="true">
        <header className={styles.header}>
          <button type="button" className={styles.back} onClick={onClose}>
            Home
          </button>
          <div className={styles.brandBlock}>
            <h1 className={styles.brand}>F.I.G.A.</h1>
          </div>
        </header>
        <div className={styles.main}>
          <LoadingBlock label="Loading arena" />
        </div>
      </div>
    );
  }

  if (!status) {
    return (
      <div className={styles.shell} role="dialog" aria-modal="true">
        <header className={styles.header}>
          <button type="button" className={styles.back} onClick={onClose}>
            Home
          </button>
          <div className={styles.brandBlock}>
            <h1 className={styles.brand}>F.I.G.A.</h1>
          </div>
        </header>
        <div className={styles.main}>
          <p className={styles.error}>{error ?? "Could not open F.I.G.A."}</p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.shell} role="dialog" aria-modal="true">
      <header className={styles.header}>
        <button type="button" className={styles.back} onClick={onClose}>
          Home
        </button>
        <div className={styles.brandBlock}>
          <h1 className={styles.brand}>F.I.G.A.</h1>
          <p className={styles.tagline}>Fighters In Glorious Arenas</p>
        </div>
        {status.hasChampionBadge ? (
          <span className={styles.badge}>Arena Champion</span>
        ) : null}
      </header>

      <div className={styles.main}>
        {error ? <p className={styles.error}>{error}</p> : null}

        {screen === "hub" && !status.seenTutorial ? (
          <section className={styles.panel}>
            <h2>How to play</h2>
            <p>Two fighters stand on one line. Move to control the space.</p>
            <p>
              Attack has a wind up, a hit moment, and a recovery. Punish empty
              swings.
            </p>
            <p>Each win brings a harder foe. Points rise with every clear.</p>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnPrimary}`}
              disabled={busy}
              onClick={() => void onDismissTutorial()}
            >
              <BusyLabel busy={busy} idle="Got it" pending="Saving…" />
            </button>
          </section>
        ) : null}

        {screen === "hub" && status.seenTutorial ? (
          <>
            <section className={styles.panel}>
              <div className={styles.stats}>
                <div className={styles.stat}>
                  <span className={styles.statLabel}>Best score</span>
                  <span className={styles.statValue}>
                    {status.bestScore.toLocaleString("en-US")}
                  </span>
                </div>
                <div className={styles.stat}>
                  <span className={styles.statLabel}>Your place</span>
                  <span className={styles.statValue}>
                    {status.selfRank != null ? `#${status.selfRank}` : "n/a"}
                  </span>
                </div>
                <div className={styles.stat}>
                  <span className={styles.statLabel}>Next champion prize</span>
                  <span className={styles.statValue}>
                    {Number(status.nextChampionPrize).toLocaleString("en-US")}
                  </span>
                </div>
                <div className={styles.stat}>
                  <span className={styles.statLabel}>Level 1 base</span>
                  <span className={styles.statValue}>
                    {figaPointsForLevel(1).toLocaleString("en-US")}
                  </span>
                </div>
              </div>
              <div className={styles.row} style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnPrimary}`}
                  disabled={busy}
                  onClick={() => void onPlay()}
                >
                  <BusyLabel busy={busy} idle="Fight" pending="Starting…" />
                </button>
              </div>
              <p className={styles.hint}>
                Keys: arrows or A/D to move, space or J to attack. Each next
                level is worth 2.3× the last. Clear fast for up to +50% speed
                bonus. Money goes only to the live number one.
              </p>
            </section>

            <section className={styles.panel}>
              <h2>Leaderboard</h2>
              <div className={styles.toggleRow}>
                <div>
                  <strong>Show my score on the leaderboard</strong>
                  <p className={styles.hint}>
                    Off until you publish after a match. Publishing can claim
                    the champion prize if you take first place.
                  </p>
                </div>
                <button
                  type="button"
                  className={`${styles.switch} ${status.published ? styles.switchOn : ""}`}
                  aria-pressed={status.published}
                  aria-label="Show my score on the leaderboard"
                  disabled={busy || status.bestScore <= 0}
                  onClick={() => {
                    if (status.published) void onUnpublish();
                    else void onPublish();
                  }}
                >
                  <span className={styles.knob} />
                </button>
              </div>
              {status.leaderboard.length === 0 ? (
                <p className={styles.hint}>No published scores yet.</p>
              ) : (
                <ul className={styles.leaderboard}>
                  {status.leaderboard.map((row) => (
                    <li key={`${row.rank}-${row.nick}`} data-self={row.isSelf}>
                      <span className={styles.rank}>#{row.rank}</span>
                      <span className={styles.nick}>
                        {row.nick}
                        {row.champion ? (
                          <span className={styles.crown} title="Champion">
                            ★
                          </span>
                        ) : null}
                      </span>
                      <span className={styles.score}>
                        {row.score.toLocaleString("en-US")}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        ) : null}

        {screen === "fight" ? (
          <>
            <div className={styles.arenaWrap}>
              <canvas ref={canvasRef} className={styles.canvas} />
              {paused ? <div className={styles.paused}>PAUSED</div> : null}
            </div>
            <div className={styles.row}>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSecondary}`}
                onClick={() => setPaused((p) => !p)}
              >
                {paused ? "Resume" : "Pause"}
              </button>
            </div>
            <div className={styles.controls}>
              <button
                type="button"
                className={`${styles.pad} ${heldUi.left ? styles.padHeld : ""}`}
                aria-label="Move left"
                onPointerDown={bindPad("left")}
                onPointerUp={unbindPad("left")}
                onPointerCancel={unbindPad("left")}
              >
                ←
              </button>
              <button
                type="button"
                className={`${styles.pad} ${heldUi.right ? styles.padHeld : ""}`}
                aria-label="Move right"
                onPointerDown={bindPad("right")}
                onPointerUp={unbindPad("right")}
                onPointerCancel={unbindPad("right")}
              >
                →
              </button>
              <button
                type="button"
                className={`${styles.pad} ${styles.padAttack} ${heldUi.attack ? styles.padHeld : ""}`}
                aria-label="Attack"
                onPointerDown={bindPad("attack")}
                onPointerUp={unbindPad("attack")}
                onPointerCancel={unbindPad("attack")}
              >
                HIT
              </button>
            </div>
          </>
        ) : null}

        {screen === "round" && roundSummary ? (
          <section className={styles.panel}>
            <h2>Fight {roundSummary.level} cleared</h2>
            <p>
              Base {roundSummary.basePoints.toLocaleString("en-US")} points.
            </p>
            <p>
              {roundSummary.speedBonusPoints > 0
                ? `Speed bonus +${roundSummary.speedBonusPoints.toLocaleString("en-US")} (cleared fast).`
                : "Speed bonus +0 (too slow for a bonus)."}
            </p>
            <p>
              Fight total{" "}
              {roundSummary.totalPoints.toLocaleString("en-US")}. Run score{" "}
              {runScoreUi.toLocaleString("en-US")}.
            </p>
            <div className={styles.row}>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnPrimary}`}
                disabled={busy}
                onClick={() => continueAfterRound()}
              >
                {levelsClearedRef.current >= FIGA_MAX_LEVEL
                  ? "Finish run"
                  : "Next fight"}
              </button>
            </div>
          </section>
        ) : null}

        {screen === "result" ? (
          <section className={styles.panel}>
            <h2>Run over</h2>
            <p>
              Cleared {resultLevels} fight
              {resultLevels === 1 ? "" : "s"} for{" "}
              {resultScore.toLocaleString("en-US")} points.
            </p>
            <p>
              Best score: {resultBest.toLocaleString("en-US")}
              {resultPersonalBest ? " (new best)" : ""}.
            </p>
            {resultFights.length > 0 ? (
              <ul className={styles.leaderboard}>
                {resultFights.map((f) => (
                  <li key={f.level}>
                    <span className={styles.rank}>Lv {f.level}</span>
                    <span className={styles.nick}>
                      {f.basePoints.toLocaleString("en-US")}
                      {f.speedBonusPoints > 0
                        ? ` +${f.speedBonusPoints.toLocaleString("en-US")} speed`
                        : " +0 speed"}
                    </span>
                    <span className={styles.score}>
                      {f.totalPoints.toLocaleString("en-US")}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className={styles.row}>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnPrimary}`}
                disabled={busy || resultBest <= 0}
                onClick={() => void onPublish()}
              >
                <BusyLabel
                  busy={busy}
                  idle="Publish score to leaderboard"
                  pending="Publishing…"
                />
              </button>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSecondary}`}
                disabled={busy}
                onClick={() => {
                  setScreen("hub");
                  void reload();
                }}
              >
                Back
              </button>
            </div>
            <p className={styles.hint}>
              Publishing is optional. Only the live number one gets money, once,
              when they take the top spot.
            </p>
          </section>
        ) : null}
      </div>
    </div>
  );
}

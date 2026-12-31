import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  FIGA_ARENA_WIDTH,
  FIGA_MAX_LEVEL,
  FIGA_TICK_HZ,
  createFigaEnemyThinking,
  createFigaFight,
  figaEnemyTier,
  figaMulberry32,
  figaPointsForLevelBig,
  figaPointsForLevelString,
  figaSpeedBonusPointsBig,
  formatFigaScore,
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
  startFigaRun,
  submitFigaRun,
} from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { PlayerName } from "../components/PlayerName";
import { formatMoney } from "../lib/formatMoney";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./Figa.module.css";

interface Props {
  onClose: () => void;
}

type Screen = "hub" | "fight" | "round" | "result";

const EMPTY_INPUT: FigaTickInput = { press: false };

function sameInput(a: FigaTickInput, b: FigaTickInput): boolean {
  return a.press === b.press;
}

type SpritePack = {
  arena: HTMLImageElement;
  hitFx: HTMLImageElement;
  parryFx: HTMLImageElement;
  player: Record<"idle" | "attack" | "hurt" | "ko", HTMLImageElement>;
  enemy: Record<
    1 | 2 | 3,
    Record<"idle" | "attack", HTMLImageElement>
  >;
  enemyHurt: HTMLImageElement;
  enemyKo: HTMLImageElement;
};

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

async function loadSprites(): Promise<SpritePack> {
  const [
    arena,
    hitFx,
    parryFx,
    pIdle,
    pAttack,
    pHurt,
    pKo,
    e1Idle,
    e1Attack,
    e2Idle,
    e2Attack,
    e3Idle,
    e3Attack,
    eHurt,
    eKo,
  ] = await Promise.all([
    loadImage("/figa/figa-arena.jpg"),
    loadImage("/figa/figa-hit-fx.png"),
    loadImage("/figa/figa-parry-fx.png"),
    loadImage("/figa/figa-player-idle.png"),
    loadImage("/figa/figa-player-attack.png"),
    loadImage("/figa/figa-player-hurt.png"),
    loadImage("/figa/figa-player-ko.png"),
    loadImage("/figa/figa-enemy1-idle.png"),
    loadImage("/figa/figa-enemy1-attack.png"),
    loadImage("/figa/figa-enemy2-idle.png"),
    loadImage("/figa/figa-enemy2-attack.png"),
    loadImage("/figa/figa-enemy3-idle.png"),
    loadImage("/figa/figa-enemy3-attack.png"),
    loadImage("/figa/figa-enemy-hurt.png"),
    loadImage("/figa/figa-enemy-ko.png"),
  ]);
  return {
    arena,
    hitFx,
    parryFx,
    player: { idle: pIdle, attack: pAttack, hurt: pHurt, ko: pKo },
    enemy: {
      1: { idle: e1Idle, attack: e1Attack },
      2: { idle: e2Idle, attack: e2Attack },
      3: { idle: e3Idle, attack: e3Attack },
    },
    enemyHurt: eHurt,
    enemyKo: eKo,
  };
}

function fighterPose(
  f: FigaFightState["player"],
  winner: FigaFightState["winner"],
  side: "player" | "enemy",
  fx: FigaFightState["fx"],
): "idle" | "attack" | "hurt" | "ko" {
  if (f.hp <= 0) return "ko";
  if (winner && winner !== side) return "ko";
  if (f.phase.kind === "exposed" && fx === "hit") return "hurt";
  if (f.phase.kind === "attack") return "attack";
  return "idle";
}

function drawHpBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  hp: number,
  maxHp: number,
  fill: string,
): void {
  ctx.fillStyle = "rgb(0 0 0 / 55%)";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = "rgb(255 255 255 / 35%)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, w, h);
  const ratio = maxHp > 0 ? Math.max(0, Math.min(1, hp / maxHp)) : 0;
  ctx.fillStyle = fill;
  ctx.fillRect(x + 1, y + 1, Math.max(0, (w - 2) * ratio), h - 2);
}

function drawFight(
  canvas: HTMLCanvasElement,
  state: FigaFightState,
  scoreSoFar: string,
  sprites: SpritePack | null,
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const scale = w / FIGA_ARENA_WIDTH;
  const groundY = h * 0.78;

  ctx.clearRect(0, 0, w, h);

  if (sprites?.arena) {
    ctx.drawImage(sprites.arena, 0, 0, w, h);
    ctx.fillStyle = "rgb(6 10 18 / 28%)";
    ctx.fillRect(0, 0, w, h);
  } else {
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#1a2740");
    grad.addColorStop(1, "#0c1320");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#243552";
    ctx.fillRect(0, groundY, w, h - groundY);
  }

  ctx.strokeStyle = "#f0b446";
  ctx.lineWidth = Math.max(2, 3 * scale);
  ctx.beginPath();
  ctx.moveTo(0, groundY);
  ctx.lineTo(w, groundY);
  ctx.stroke();

  const spriteH = Math.min(h * 0.52, 148 * scale);
  const spriteW = spriteH;

  const drawFighterSprite = (
    f: FigaFightState["player"],
    side: "player" | "enemy",
  ) => {
    const x = f.x * scale;
    const pose = fighterPose(f, state.winner, side, state.fx);
    let img: HTMLImageElement | null = null;
    if (sprites) {
      if (side === "player") {
        img = sprites.player[pose];
      } else {
        const tier = figaEnemyTier(state.level);
        if (pose === "ko") img = sprites.enemyKo;
        else if (pose === "hurt") img = sprites.enemyHurt;
        else img = sprites.enemy[tier][pose === "attack" ? "attack" : "idle"];
      }
    }

    const top = groundY - spriteH * 0.92;
    if (img) {
      ctx.save();
      if (f.phase.kind === "attack") {
        ctx.shadowColor =
          side === "enemy" ? "rgb(255 80 60 / 90%)" : "rgb(80 255 220 / 80%)";
        ctx.shadowBlur = 18 * scale;
      } else if (f.phase.kind === "exposed") {
        ctx.globalAlpha = 0.85;
      }
      ctx.drawImage(img, x - spriteW / 2, top, spriteW, spriteH);
      ctx.restore();
    } else {
      ctx.fillStyle = side === "player" ? "#40c4b0" : "#dc6048";
      ctx.fillRect(x - 18 * scale, top + spriteH * 0.2, 36 * scale, spriteH * 0.7);
    }

    if (f.phase.kind === "defend" && state.countdown == null) {
      ctx.fillStyle = "rgb(120 200 255 / 55%)";
      ctx.font = `700 ${Math.max(10, Math.floor(w * 0.028))}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("GUARD", x, top - 6 * scale);
    } else if (f.phase.kind === "exposed") {
      ctx.fillStyle = "rgb(255 160 80 / 85%)";
      ctx.font = `700 ${Math.max(10, Math.floor(w * 0.028))}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("OPEN", x, top - 6 * scale);
    }
  };

  drawFighterSprite(state.player, "player");
  drawFighterSprite(state.enemy, "enemy");

  if (sprites && state.fxTicks > 0 && state.fx !== "none") {
    const midX = ((state.player.x + state.enemy.x) / 2) * scale;
    const fxSize = 70 * scale;
    const fxImg =
      state.fx === "block" || state.fx === "whiff"
        ? sprites.parryFx
        : sprites.hitFx;
    ctx.globalAlpha = Math.min(1, state.fxTicks / 8);
    ctx.drawImage(
      fxImg,
      midX - fxSize / 2,
      groundY - spriteH * 0.7,
      fxSize,
      fxSize,
    );
    ctx.globalAlpha = 1;
  }

  if (state.countdown) {
    ctx.fillStyle = "rgb(8 12 20 / 40%)";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#f0b446";
    ctx.textAlign = "center";
    ctx.font = `800 ${Math.max(36, Math.floor(w * 0.14))}px sans-serif`;
    ctx.fillText(state.countdown, w / 2, h * 0.45);
  }

  const barW = w * 0.34;
  const barH = Math.max(10, 12 * scale);
  const barY = 28 * scale;
  drawHpBar(
    ctx,
    12 * scale,
    barY,
    barW,
    barH,
    state.player.hp,
    state.player.maxHp,
    "#40c4b0",
  );
  drawHpBar(
    ctx,
    w - 12 * scale - barW,
    barY,
    barW,
    barH,
    state.enemy.hp,
    state.enemy.maxHp,
    "#dc6048",
  );

  ctx.fillStyle = "#f0b446";
  ctx.font = `700 ${Math.max(12, Math.floor(w * 0.038))}px sans-serif`;
  ctx.textAlign = "left";
  ctx.fillText(`Score ${formatFigaScore(scoreSoFar)}`, 12 * scale, 18 * scale);
  ctx.textAlign = "right";
  ctx.fillText(`Fight ${state.level}`, w - 12 * scale, 18 * scale);
  ctx.textAlign = "left";
  ctx.fillStyle = "#d7e3f3";
  ctx.font = `600 ${Math.max(10, Math.floor(w * 0.028))}px sans-serif`;
  ctx.fillText("You", 12 * scale, barY + barH + 12 * scale);
  ctx.textAlign = "right";
  ctx.fillText("Rival", w - 12 * scale, barY + barH + 12 * scale);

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
  const [resultScore, setResultScore] = useState("0");
  const [resultLevels, setResultLevels] = useState(0);
  const [resultBest, setResultBest] = useState("0");
  const [resultPersonalBest, setResultPersonalBest] = useState(false);
  const [resultFights, setResultFights] = useState<FigaFightScoreBreakdown[]>(
    [],
  );
  const [resultChampion, setResultChampion] = useState(false);
  const [resultPrize, setResultPrize] = useState<string | null>(null);
  const [roundSummary, setRoundSummary] =
    useState<FigaFightScoreBreakdown | null>(null);
  const [runScoreUi, setRunScoreUi] = useState("0");
  const [pressHeld, setPressHeld] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const heldRef = useRef<FigaTickInput>({ ...EMPTY_INPUT });
  const spritesRef = useRef<SpritePack | null>(null);
  const runIdRef = useRef<string | null>(null);
  const runTokenRef = useRef<string | null>(null);
  const seedRef = useRef(0);
  const fightLogsRef = useRef<FigaInputEvent[][]>([]);
  const currentLogRef = useRef<FigaInputEvent[]>([]);
  const lastRecordedRef = useRef<FigaTickInput>({ ...EMPTY_INPUT });
  const stateRef = useRef<FigaFightState | null>(null);
  const rngRef = useRef<() => number>(() => 0.5);
  const thinkingRef = useRef(createFigaEnemyThinking());
  const levelsClearedRef = useRef(0);
  const runScoreRef = useRef(0n);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef(0);
  const accRef = useRef(0);
  const visibleRef = useRef(true);
  const endingRef = useRef(false);

  const reload = useCallback(async () => {
    const next = await fetchFiga();
    setStatus(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [next, sprites] = await Promise.all([
          fetchFiga(),
          loadSprites().catch(() => null),
        ]);
        if (!cancelled) {
          spritesRef.current = sprites;
          setStatus(next);
        }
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

  const setPress = (down: boolean) => {
    heldRef.current.press = down;
    setPressHeld(down);
  };

  const onPadDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setPress(true);
  };

  const onPadUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setPress(false);
  };

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (screen !== "fight") return;
      if (e.repeat) return;
      if (e.key === " " || e.code === "Space") {
        e.preventDefault();
        setPress(true);
      } else if (e.key === "p" || e.key === "P" || e.key === "Escape") {
        e.preventDefault();
        setPaused((p) => !p);
      }
    }
    function onKeyUp(e: KeyboardEvent) {
      if (e.key === " " || e.code === "Space") {
        e.preventDefault();
        setPress(false);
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
    thinkingRef.current = createFigaEnemyThinking();
    stateRef.current = createFigaFight(fightSeed, level);
    currentLogRef.current = [];
    lastRecordedRef.current = { ...EMPTY_INPUT };
    endingRef.current = false;
  }, []);

  const finishRun = useCallback(
    async (_levelsCleared: number) => {
      const runId = runIdRef.current;
      const runToken = runTokenRef.current;
      if (!runId || !runToken) return;
      setBusy(true);
      setError(null);
      try {
        const submitLogs = fightLogsRef.current;
        if (submitLogs.length === 0) {
          throw new Error("Empty run");
        }
        const res = await submitFigaRun({
          runId,
          runToken,
          fightLogs: submitLogs,
        });
        setResultScore(res.score);
        setResultLevels(res.levelsCleared);
        setResultBest(res.bestScore);
        setResultPersonalBest(res.personalBest);
        setResultFights(res.fights);
        setResultChampion(res.becameChampion);
        setResultPrize(res.prizePaid);
        setRoundSummary(null);
        setScreen("result");
        await reload();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Submit failed");
        setScreen("hub");
      } finally {
        setBusy(false);
        runIdRef.current = null;
        runTokenRef.current = null;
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
      if (endingRef.current) return;
      endingRef.current = true;
      if (state.winner === "player") {
        fightLogsRef.current.push(currentLogRef.current);
        currentLogRef.current = [];
        levelsClearedRef.current = state.level;
        const basePoints = figaPointsForLevelBig(state.level);
        const speedBonusPoints = figaSpeedBonusPointsBig(
          basePoints,
          state.combatTicks,
        );
        const totalPoints = basePoints + speedBonusPoints;
        runScoreRef.current += totalPoints;
        setRunScoreUi(runScoreRef.current.toString(10));
        setRoundSummary({
          level: state.level,
          ticks: state.combatTicks,
          basePoints: basePoints.toString(10),
          speedBonusPoints: speedBonusPoints.toString(10),
          totalPoints: totalPoints.toString(10),
        });
        setScreen("round");
        return;
      }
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
    setPressHeld(false);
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
              prev.press = input.press;
            } else {
              log.push({ tick: state.tick, press: input.press });
            }
            lastRecordedRef.current = { ...input };
          }
          stepFigaFight(state, input, rngRef.current, thinkingRef.current);
          if (state.winner) {
            drawFight(
              canvas,
              state,
              runScoreRef.current.toString(10),
              spritesRef.current,
            );
            window.setTimeout(() => {
              void advanceOrEnd(state);
            }, 650);
            break;
          }
        }
      }

      drawFight(
        canvas,
        state,
        runScoreRef.current.toString(10),
        spritesRef.current,
      );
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
      runTokenRef.current = started.runToken;
      seedRef.current = started.seed;
      fightLogsRef.current = [];
      levelsClearedRef.current = 0;
      runScoreRef.current = 0n;
      setRunScoreUi("0");
      setRoundSummary(null);
      setResultFights([]);
      setResultChampion(false);
      setResultPrize(null);
      heldRef.current = { ...EMPTY_INPUT };
      setPressHeld(false);
      beginFightLevel(1, started.seed);
      setPaused(false);
      setScreen("fight");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start");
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
      <div
        className={styles.shell}
        data-app="figa"
        role="dialog"
        aria-modal="true"
      >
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
      <div
        className={styles.shell}
        data-app="figa"
        role="dialog"
        aria-modal="true"
      >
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
    <div
      className={styles.shell}
      data-app="figa"
      role="dialog"
      aria-modal="true"
      data-screen={screen}
    >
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
            <p>One button. Tap, click, or press space.</p>
            <p>
              Stand still to guard. Strike when they are open. Spamming leaves
              you open.
            </p>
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
                    {formatFigaScore(status.bestScore)}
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
                    {formatMoney(Number(status.nextChampionPrize))}
                  </span>
                </div>
                <div className={styles.stat}>
                  <span className={styles.statLabel}>Level 1 base</span>
                  <span className={styles.statValue}>
                    {formatFigaScore(figaPointsForLevelString(1))}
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
                Your best score always shows on the leaderboard. Clear fast for
                up to +50% speed bonus. Money goes only to the live number one.
              </p>
            </section>

            <section className={styles.panel}>
              <h2>Leaderboard</h2>
              {status.leaderboard.length === 0 ? (
                <p className={styles.hint}>No scores yet. Be the first.</p>
              ) : (
                <ul className={styles.leaderboard}>
                  {status.leaderboard.map((row) => (
                    <li key={`${row.rank}-${row.nick}`} data-self={row.isSelf}>
                      <span className={styles.rank}>#{row.rank}</span>
                      <span className={styles.nick}>
                        <PlayerName nick={row.nick} />
                        {row.champion ? (
                          <span className={styles.crown} title="Champion">
                            ★
                          </span>
                        ) : null}
                      </span>
                      <span className={styles.score}>
                        {formatFigaScore(row.score)}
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
                className={`${styles.pad} ${styles.padFight} ${pressHeld ? styles.padHeld : ""}`}
                aria-label="Strike"
                onPointerDown={onPadDown}
                onPointerUp={onPadUp}
                onPointerCancel={onPadUp}
              >
                FIGHT
              </button>
            </div>
            <p className={styles.hint}>
              Space, click, or tap. Hold still to guard. Strike when they show
              OPEN.
            </p>
          </>
        ) : null}

        {screen === "round" && roundSummary ? (
          <section className={styles.panel}>
            <h2>Fight {roundSummary.level} cleared</h2>
            <p>
              Base {formatFigaScore(roundSummary.basePoints)} points.
            </p>
            <p>
              {BigInt(roundSummary.speedBonusPoints) > 0n
                ? `Speed bonus +${formatFigaScore(roundSummary.speedBonusPoints)} (cleared fast).`
                : "Speed bonus +0 (too slow for a bonus)."}
            </p>
            <p>
              Fight total {formatFigaScore(roundSummary.totalPoints)}.
              Run score {formatFigaScore(runScoreUi)}.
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
              {formatFigaScore(resultScore)} points.
            </p>
            <p>
              Best score: {formatFigaScore(resultBest)}
              {resultPersonalBest ? " (new best)" : ""}.
            </p>
            {resultChampion ? (
              <p className={styles.championLine}>
                Arena Champion!
                {resultPrize
                  ? ` Prize ${formatMoney(Number(resultPrize))} money.`
                  : ""}
              </p>
            ) : null}
            {resultFights.length > 0 ? (
              <ul className={styles.leaderboard}>
                {resultFights.map((f) => (
                  <li key={f.level}>
                    <span className={styles.rank}>Fight {f.level}</span>
                    <span className={styles.nick}>
                      {formatFigaScore(f.basePoints)}
                      {BigInt(f.speedBonusPoints) > 0n
                        ? ` +${formatFigaScore(f.speedBonusPoints)} speed`
                        : " +0 speed"}
                    </span>
                    <span className={styles.score}>
                      {formatFigaScore(f.totalPoints)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className={styles.row}>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnPrimary}`}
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
              Your best is on the leaderboard. Only the live number one gets
              money, once, when they take the top spot.
            </p>
          </section>
        ) : null}
      </div>
    </div>
  );
}

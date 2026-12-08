import { useEffect, useRef, useState } from "react";
import type { HomeActiveHackView } from "@h4ck/shared";
import type { GlobalClockView } from "../hooks/useGlobalClock";
import { formatRemaining } from "../lib/formatDuration";
import {
  INTERCEPTION_FAIL_HINT,
  INTERCEPTION_FIRST_TIP,
  INTERCEPTION_HIGH_HINT,
  INTERCEPTION_HIGH_PCT,
  INTERCEPTION_LABEL,
  INTERCEPTION_TOOLTIP,
  hasSeenInterceptionIntro,
  markInterceptionIntroSeen,
} from "../lib/interceptionUi";
import styles from "./HomeWidgets.module.css";

function hackTypeLabel(type: string): string {
  if (type === "steal_data") return "Steal";
  if (type === "scam") return "Scam";
  if (type === "spy") return "Spy";
  if (type === "disinfo") return "Disinfo";
  if (type === "hidden_port") return "Hidden port";
  if (type === "sabotage") return "Sabotage";
  if (type === "block_services") return "Block services";
  if (type === "electoral_interference") return "Electoral interference";
  if (type === "counter_hack") return "Counter hack";
  return type;
}

/** Elapsed fraction of the job window (0 empty → 1 full). */
function completionRatio(
  startedAt: string,
  endsAt: string,
  nowMs: number,
): number {
  const start = new Date(startedAt).getTime();
  const end = new Date(endsAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return 0;
  }
  if (nowMs <= start) return 0;
  if (nowMs >= end) return 1;
  return Math.max(0, Math.min(1, (nowMs - start) / (end - start)));
}

/** Shrink donuts as Parallel Threads slots pile up (keep the widget short). */
function donutPixelSize(count: number, wide: boolean): number {
  const bump = wide ? 4 : 0;
  if (count <= 2) return 36 + bump;
  if (count <= 4) return 30 + bump;
  if (count <= 6) return 26 + bump;
  if (count <= 8) return 22 + bump;
  return 18 + bump;
}

function donutDensity(count: number): "sparse" | "mid" | "dense" | "tight" {
  if (count <= 4) return "sparse";
  if (count <= 6) return "mid";
  if (count <= 8) return "dense";
  return "tight";
}

function InterceptionBar({
  tracking,
  policeLocked,
}: {
  tracking: number;
  policeLocked: boolean;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(tracking * 100)));
  const level = pct >= INTERCEPTION_HIGH_PCT ? "high" : pct >= 45 ? "mid" : "low";
  const [showIntro, setShowIntro] = useState(false);
  const [showFailHint, setShowFailHint] = useState(false);
  const prevTracking = useRef<number | null>(null);

  useEffect(() => {
    if (hasSeenInterceptionIntro()) return;
    setShowIntro(true);
    markInterceptionIntroSeen();
    const timer = window.setTimeout(() => setShowIntro(false), 12_000);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const prev = prevTracking.current;
    prevTracking.current = tracking;
    if (prev == null) return;
    if (tracking <= prev + 0.001) return;
    setShowFailHint(true);
    const timer = window.setTimeout(() => setShowFailHint(false), 8_000);
    return () => window.clearTimeout(timer);
  }, [tracking]);

  const softHint = showFailHint
    ? INTERCEPTION_FAIL_HINT
    : showIntro
      ? INTERCEPTION_FIRST_TIP
      : level === "high" && !policeLocked
        ? INTERCEPTION_HIGH_HINT
        : null;

  return (
    <div
      className={styles.heat}
      data-locked={policeLocked ? "true" : "false"}
      data-level={level}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-label={
        policeLocked
          ? `Police lock on. Interception ${pct} percent`
          : `${INTERCEPTION_LABEL} ${pct} percent. ${INTERCEPTION_TOOLTIP}`
      }
      title={INTERCEPTION_TOOLTIP}
    >
      <div className={styles.heatLabelRow}>
        <span className={styles.heatLabel}>{INTERCEPTION_LABEL}</span>
        <span className={styles.heatPct}>{pct}%</span>
      </div>
      <span className={styles.heatTrack} aria-hidden="true">
        <span className={styles.heatFill} style={{ width: `${pct}%` }} />
      </span>
      {softHint ? (
        <p className={styles.heatHint} role="status">
          {softHint}
        </p>
      ) : null}
    </div>
  );
}

function HackDonut({
  job,
  nowMs,
  sizePx,
}: {
  job: HomeActiveHackView;
  nowMs: number;
  sizePx: number;
}) {
  const progress = completionRatio(job.startedAt, job.endsAt, nowMs);
  const pct = Math.round(progress * 100);
  const leftLabel = formatRemaining(job.endsAt, nowMs);
  const typeLabel = hackTypeLabel(job.hackType);
  const radius = 14;
  const circumference = 2 * Math.PI * radius;
  const dash = circumference * progress;
  const stroke = sizePx <= 22 ? 3.2 : 4;
  const label = sizePx <= 20 ? `${pct}` : `${pct}%`;

  return (
    <div
      className={styles.donut}
      style={{ width: sizePx, height: sizePx }}
      role="img"
      aria-label={`${typeLabel} on ${job.targetLabel}, ${pct} percent complete, ${leftLabel} remaining`}
      title={`${typeLabel}, ${job.targetLabel}, ${pct} percent, ${leftLabel} remaining`}
    >
      <svg
        className={styles.donutSvg}
        viewBox="0 0 36 36"
        width={sizePx}
        height={sizePx}
        aria-hidden="true"
      >
        <circle
          className={styles.donutTrack}
          cx="18"
          cy="18"
          r={radius}
          fill="none"
          strokeWidth={stroke}
        />
        <circle
          className={styles.donutProgress}
          cx="18"
          cy="18"
          r={radius}
          fill="none"
          strokeWidth={stroke}
          strokeDasharray={`${dash} ${circumference}`}
          strokeLinecap="round"
          transform="rotate(-90 18 18)"
        />
      </svg>
      <span
        className={styles.donutLabel}
        style={{ fontSize: sizePx <= 22 ? "0.48rem" : sizePx <= 30 ? "0.55rem" : "0.62rem" }}
        aria-hidden="true"
      >
        {label}
      </span>
    </div>
  );
}

function HackCountdownCard({
  activeHacks,
  tracking,
  policeLocked,
}: {
  activeHacks: HomeActiveHackView[];
  tracking: number;
  policeLocked: boolean;
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [wide, setWide] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(min-width: 900px)").matches,
  );
  const hasJobs = activeHacks.length > 0;
  const donutCount = activeHacks.length;
  const sizePx = donutPixelSize(donutCount, wide);
  const density = donutDensity(donutCount);

  useEffect(() => {
    if (!hasJobs) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasJobs]);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 900px)");
    const onChange = () => setWide(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return (
    <article
      className={styles.card}
      data-widget="hack"
      aria-label="Active hack"
    >
      <p className={styles.eyebrow}>H4CK</p>
      {hasJobs ? (
        <div
          className={styles.donutRow}
          data-density={density}
          aria-live="polite"
        >
          {activeHacks.map((job) => (
            <HackDonut
              key={job.id}
              job={job}
              nowMs={nowMs}
              sizePx={sizePx}
            />
          ))}
        </div>
      ) : (
        <>
          <p className={styles.idleValue}>No hack running</p>
          <p className={styles.clockDate}>Start one in H4CK</p>
        </>
      )}
      <InterceptionBar tracking={tracking} policeLocked={policeLocked} />
    </article>
  );
}

interface HomeWidgetsProps {
  clock: Pick<
    GlobalClockView,
    "timeWithSeconds" | "dateLabel" | "gameDayUtc" | "synced"
  >;
  /** When true, show the H4CK countdown + Interception card next to the clock. */
  h4ckInstalled: boolean;
  activeHacks: HomeActiveHackView[];
  tracking: number;
  policeLocked: boolean;
}

export function HomeWidgets({
  clock,
  h4ckInstalled,
  activeHacks,
  tracking,
  policeLocked,
}: HomeWidgetsProps) {
  const timeText = clock.synced ? clock.timeWithSeconds : "--:--:--";
  const dateText = clock.synced && clock.dateLabel ? clock.dateLabel : "Syncing…";
  const slots = h4ckInstalled ? 2 : 1;

  return (
    <aside
      className={styles.widgets}
      data-slots={slots}
      aria-label="Home widgets"
    >
      <article
        className={styles.card}
        data-widget="clock"
        aria-label="Game clock"
      >
        <p className={styles.eyebrow}>Local time</p>
        <p className={styles.clockTime} aria-live="polite">
          {timeText}
        </p>
        <p className={styles.clockDate}>{dateText}</p>
      </article>

      {h4ckInstalled ? (
        <HackCountdownCard
          activeHacks={activeHacks}
          tracking={tracking}
          policeLocked={policeLocked}
        />
      ) : null}
    </aside>
  );
}

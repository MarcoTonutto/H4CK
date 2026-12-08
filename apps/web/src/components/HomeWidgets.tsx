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

function remainingRatio(
  startedAt: string,
  endsAt: string,
  nowMs: number,
): number {
  const start = new Date(startedAt).getTime();
  const end = new Date(endsAt).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return 0;
  }
  const left = end - nowMs;
  if (left <= 0) return 0;
  return Math.max(0, Math.min(1, left / (end - start)));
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

const DONUT_R = 14;
const DONUT_C = 2 * Math.PI * DONUT_R;

function HackDonut({
  job,
  nowMs,
}: {
  job: HomeActiveHackView;
  nowMs: number;
}) {
  const remain = remainingRatio(job.startedAt, job.endsAt, nowMs);
  const leftLabel = formatRemaining(job.endsAt, nowMs);
  const typeLabel = hackTypeLabel(job.hackType);
  const dash = DONUT_C * remain;

  return (
    <div
      className={styles.donut}
      role="img"
      aria-label={`${typeLabel} on ${job.targetLabel}, ${leftLabel} remaining`}
      title={`${typeLabel} · ${job.targetLabel} · ${leftLabel}`}
    >
      <svg
        className={styles.donutSvg}
        viewBox="0 0 36 36"
        width="36"
        height="36"
        aria-hidden="true"
      >
        <circle
          className={styles.donutTrack}
          cx="18"
          cy="18"
          r={DONUT_R}
          fill="none"
          strokeWidth="4"
        />
        <circle
          className={styles.donutProgress}
          cx="18"
          cy="18"
          r={DONUT_R}
          fill="none"
          strokeWidth="4"
          strokeDasharray={`${dash} ${DONUT_C}`}
          strokeLinecap="round"
          transform="rotate(-90 18 18)"
        />
      </svg>
      <span className={styles.donutLabel} aria-hidden="true">
        {typeLabel.slice(0, 1)}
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
  const hasJobs = activeHacks.length > 0;

  useEffect(() => {
    if (!hasJobs) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasJobs]);

  return (
    <article
      className={styles.card}
      data-widget="hack"
      aria-label="Active hack"
    >
      <p className={styles.eyebrow}>H4CK</p>
      {hasJobs ? (
        <div className={styles.donutRow} aria-live="polite">
          {activeHacks.map((job) => (
            <HackDonut key={job.id} job={job} nowMs={nowMs} />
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

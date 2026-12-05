import { useEffect, useState } from "react";
import type { ProfileHiddenIntel } from "@h4ck/shared";
import styles from "./CipherIntel.module.css";

const GLYPHS = "01ABCDEF#@$%*+/=?█▓▒░";

function formatSnap(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function scramble(len: number, seed: number): string {
  let out = "";
  let x = seed >>> 0;
  for (let i = 0; i < len; i += 1) {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    out += GLYPHS[x % GLYPHS.length]!;
  }
  return out;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return reduced;
}

function CipherLine({
  label,
  plain,
  unlocked,
  tick,
  reduced,
}: {
  label: string;
  plain: string;
  unlocked: boolean;
  tick: number;
  reduced: boolean;
}) {
  const cipher = reduced
    ? "••••••••"
    : scramble(Math.max(8, plain.length), tick + label.length * 17);
  return (
    <div className={styles.row}>
      <span className={styles.label}>{label}</span>
      <span
        className={unlocked ? styles.plain : styles.cipher}
        aria-label={unlocked ? `${label}: ${plain}` : `${label}: encrypted`}
      >
        {unlocked ? plain : cipher}
      </span>
    </div>
  );
}

/**
 * Hidden profile intel: encrypted scramble until spy unlock (or self).
 * Respects prefers-reduced-motion; lighter tick on narrow viewports.
 */
export function CipherIntel({
  unlocked,
  values,
  snappedAt,
}: {
  unlocked: boolean;
  values?: ProfileHiddenIntel;
  /** ISO snapshot time from Spy; omitted for live self-view. */
  snappedAt?: string | null;
}) {
  const reduced = usePrefersReducedMotion();
  const [tick, setTick] = useState(0);
  const [narrow, setNarrow] = useState(false);

  useEffect(() => {
    const sync = () => setNarrow(window.innerWidth < 480);
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, []);

  useEffect(() => {
    if (unlocked || reduced) return;
    const ms = narrow ? 220 : 90;
    const id = window.setInterval(() => {
      setTick((t) => (t + 1) % 10_000);
    }, ms);
    return () => window.clearInterval(id);
  }, [unlocked, reduced, narrow]);

  const money = values ? String(values.money) : "????????";
  const server =
    values == null
      ? "????????"
      : values.hasServer == null
        ? "n/a"
        : values.hasServer
          ? "online"
          : "none";
  const agents =
    values == null
      ? "????????"
      : values.agentCount == null
        ? "n/a"
        : String(values.agentCount);
  const data = values ? String(values.dataQty) : "????????";

  return (
    <section
      className={`${styles.panel}${unlocked ? ` ${styles.unlocked}` : ""}`}
      aria-live="polite"
    >
      <h3 className={styles.title}>
        {unlocked ? "Hidden intel" : "Encrypted intel"}
      </h3>
      <p className={styles.hint}>
        {unlocked
          ? snappedAt
            ? `Spy snapshot from ${formatSnap(snappedAt)}. Run Spy again to refresh.`
            : "Live view of your own intel."
          : "Locked until Spy succeeds. Server never sends sealed values."}
      </p>
      <div className={styles.grid}>
        <CipherLine
          label="Money"
          plain={money}
          unlocked={unlocked}
          tick={tick}
          reduced={reduced}
        />
        <CipherLine
          label="Server"
          plain={server}
          unlocked={unlocked}
          tick={tick + 3}
          reduced={reduced}
        />
        <CipherLine
          label="Agents"
          plain={agents}
          unlocked={unlocked}
          tick={tick + 7}
          reduced={reduced}
        />
        <CipherLine
          label="Data"
          plain={data}
          unlocked={unlocked}
          tick={tick + 11}
          reduced={reduced}
        />
      </div>
    </section>
  );
}

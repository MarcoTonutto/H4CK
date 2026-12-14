import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import {
  serverHubVizMaxLevel,
  type ServerAxisId,
} from "@h4ck/shared";
import styles from "./ServerAxisViz.module.css";

interface Props {
  axis: ServerAxisId;
  level: number;
  /** False until the first Disk purchase brings the node online. */
  hasServer: boolean;
}

/** Effective level clamped to the 1 billion cost viz ceiling for this axis. */
export function vizEffectiveLevel(axis: ServerAxisId, level: number): number {
  const max = serverHubVizMaxLevel(axis);
  return Math.max(0, Math.min(max, Math.floor(level)));
}

/** 0…1 progress toward this axis viz ceiling (presentation only). */
export function vizProgress(axis: ServerAxisId, level: number): number {
  const max = serverHubVizMaxLevel(axis);
  if (max <= 0) return 0;
  return vizEffectiveLevel(axis, level) / max;
}

function lerpInt(min: number, max: number, t: number): number {
  if (max <= min) return min;
  const clamped = Math.min(1, Math.max(0, t));
  return min + Math.round((max - min) * clamped);
}

/** Disk storage grid params (capped element count). */
export function diskVizParams(level: number, online: boolean) {
  const axis: ServerAxisId = "memory";
  const e = vizEffectiveLevel(axis, level);
  const max = serverHubVizMaxLevel(axis);
  const t = max > 0 ? e / max : 0;
  const rows = 3;
  // 4 → 16 columns across levels 0…6 (48 cells max).
  const cols = lerpInt(4, 16, t);
  const capacity = cols * rows;
  const filled = online
    ? Math.min(capacity, lerpInt(2, capacity, Math.pow(t, 0.85)))
    : 0;
  return { rows, cols, filled, capacity, effective: e, max };
}

/** CPU core grid params (24 cores max). */
export function cpuVizParams(level: number, online: boolean) {
  const axis: ServerAxisId = "power";
  const e = vizEffectiveLevel(axis, level);
  const max = serverHubVizMaxLevel(axis);
  const t = max > 0 ? e / max : 0;
  const cols = lerpInt(2, 6, t);
  const rows = lerpInt(2, 4, t);
  const cores = cols * rows;
  const lit = online ? cores : 0;
  const showBus = online && t >= 0.28;
  const pulseSeconds = 1.7 - t * 0.7;
  return { cols, rows, cores, lit, showBus, pulseSeconds, effective: e, max };
}

/** Bandwidth lane/packet params (24 packets max). */
export function bandwidthVizParams(level: number, online: boolean) {
  const axis: ServerAxisId = "speed";
  const e = vizEffectiveLevel(axis, level);
  const max = serverHubVizMaxLevel(axis);
  const t = max > 0 ? e / max : 0;
  const lanes = lerpInt(1, 6, t);
  const packetsPerLane = online ? lerpInt(1, 4, t) : 0;
  const flowSeconds = 2.6 - t * 1.4;
  return { lanes, packetsPerLane, flowSeconds, effective: e, max };
}

/** Firewall ring/spark params (6 rings + 10 sparks max). */
export function firewallVizParams(level: number, online: boolean) {
  const axis: ServerAxisId = "security";
  const e = vizEffectiveLevel(axis, level);
  const max = serverHubVizMaxLevel(axis);
  const t = max > 0 ? e / max : 0;
  const rings = online ? lerpInt(1, 6, t) : 0;
  const sparks = online ? lerpInt(0, 10, t) : 0;
  const pulseSeconds = 2.8 - t * 1.1;
  return { rings, sparks, pulseSeconds, effective: e, max };
}

/** Pause CSS motion when the viz is off-screen or the tab is hidden. */
function useVizLive(): [RefObject<HTMLDivElement | null>, boolean] {
  const ref = useRef<HTMLDivElement | null>(null);
  const [live, setLive] = useState(true);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    let inView = true;
    let pageVisible = document.visibilityState === "visible";

    const sync = () => {
      setLive(inView && pageVisible);
    };

    const onVisibility = () => {
      pageVisible = document.visibilityState === "visible";
      sync();
    };

    document.addEventListener("visibilitychange", onVisibility);

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        (entries) => {
          inView = entries.some((entry) => entry.isIntersecting);
          sync();
        },
        { threshold: 0.05 },
      );
      observer.observe(node);
    }

    sync();
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      observer?.disconnect();
    };
  }, []);

  return [ref, live];
}

function DiskViz({ level, online }: { level: number; online: boolean }) {
  const { cols, rows, filled } = diskVizParams(level, online);

  return (
    <div
      className={styles.diskGrid}
      style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}
      data-cols={cols}
      data-rows={rows}
    >
      {Array.from({ length: cols * rows }, (_, i) => {
        const on = i < filled;
        return (
          <span
            key={i}
            className={styles.diskBlock}
            data-on={on ? "true" : "false"}
            style={
              on
                ? {
                    animationDelay: `${(i % cols) * 0.08 + Math.floor(i / cols) * 0.06}s`,
                  }
                : undefined
            }
          />
        );
      })}
    </div>
  );
}

function CpuViz({ level, online }: { level: number; online: boolean }) {
  const { cols, rows, cores, lit, showBus, pulseSeconds } = cpuVizParams(
    level,
    online,
  );
  const coreSize = cols >= 5 ? 11 : cols >= 4 ? 13 : cols >= 3 ? 15 : 18;

  return (
    <div
      className={styles.cpuGrid}
      style={{
        gridTemplateColumns: `repeat(${cols}, ${coreSize}px)`,
        gridTemplateRows: `repeat(${rows}, ${coreSize}px)`,
      }}
      data-cols={cols}
      data-rows={rows}
    >
      {Array.from({ length: cores }, (_, i) => (
        <span
          key={i}
          className={styles.cpuCore}
          data-on={i < lit ? "true" : "false"}
          style={
            {
              animationDelay: `${i * 0.12}s`,
              ["--cpu-pulse"]: `${pulseSeconds}s`,
            } as CSSProperties
          }
        >
          <span className={styles.cpuPulse} />
        </span>
      ))}
      {showBus ? <span className={styles.cpuBus} aria-hidden="true" /> : null}
    </div>
  );
}

function BandwidthViz({ level, online }: { level: number; online: boolean }) {
  const { lanes, packetsPerLane, flowSeconds } = bandwidthVizParams(
    level,
    online,
  );

  return (
    <div className={styles.bwStage} data-lanes={lanes}>
      {Array.from({ length: lanes }, (_, lane) => (
        <div
          key={lane}
          className={styles.bwLane}
          data-online={online ? "true" : "false"}
        >
          <span className={styles.bwChannel} />
          {Array.from({ length: packetsPerLane }, (_, p) => (
            <span
              key={p}
              className={styles.bwPacket}
              style={{
                animationDelay: `${lane * 0.28 + p * (1.05 / Math.max(1, packetsPerLane))}s`,
                animationDuration: `${flowSeconds}s`,
              }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function FirewallViz({ level, online }: { level: number; online: boolean }) {
  const { rings, sparks, pulseSeconds } = firewallVizParams(level, online);

  return (
    <div className={styles.fwStage}>
      <div className={styles.fwCore} data-on={online ? "true" : "false"} />
      {Array.from({ length: rings }, (_, i) => (
        <span
          key={i}
          className={styles.fwRing}
          style={{
            inset: `${5 + i * (38 / Math.max(1, rings))}%`,
            animationDelay: `${i * 0.22}s`,
            animationDuration: `${pulseSeconds}s`,
          }}
        />
      ))}
      {sparks > 0
        ? Array.from({ length: sparks }, (_, i) => (
            <span
              key={`s-${i}`}
              className={styles.fwSpark}
              style={{
                left: `${10 + ((i * 41) % 80)}%`,
                animationDelay: `${i * 0.32}s`,
                animationDuration: `${1.6 + (i % 3) * 0.3}s`,
              }}
            />
          ))
        : null}
    </div>
  );
}

/**
 * Compact per-axis upgrade viz (fixed height ~64px).
 * Detail grows with level until that axis next upgrade costs 1 billion;
 * beyond the ceiling, detail stays capped. Pure CSS motion; static under
 * prefers-reduced-motion; paused when off-screen or when the document is hidden.
 */
export function ServerAxisViz({ axis, level, hasServer }: Props) {
  const [ref, live] = useVizLive();
  const effective = vizEffectiveLevel(axis, level);
  const max = serverHubVizMaxLevel(axis);
  const progress = vizProgress(axis, level);
  const online = hasServer || axis === "memory";

  return (
    <div
      ref={ref}
      className={styles.viz}
      aria-hidden="true"
      data-server-axis-viz={axis}
      data-level={level}
      data-effective-level={effective}
      data-max-level={max}
      data-progress={Math.round(progress * 100)}
      data-live={live ? "true" : "false"}
      data-online={online && (axis === "memory" || hasServer) ? "true" : "false"}
    >
      {axis === "memory" ? (
        <DiskViz level={level} online={hasServer || level > 0} />
      ) : null}
      {axis === "power" ? <CpuViz level={level} online={hasServer} /> : null}
      {axis === "speed" ? (
        <BandwidthViz level={level} online={hasServer} />
      ) : null}
      {axis === "security" ? (
        <FirewallViz level={level} online={hasServer} />
      ) : null}
      {axis === "loot" ? (
        <DataYieldViz level={level} online={hasServer} />
      ) : null}
    </div>
  );
}

/**
 * Data Yield viz params (presentation only).
 * Expanding min…max yield span + floating stolen-data diamonds (unique to loot).
 */
export function dataYieldVizParams(level: number, online: boolean) {
  const axis: ServerAxisId = "loot";
  const e = vizEffectiveLevel(axis, level);
  const max = serverHubVizMaxLevel(axis);
  const t = max > 0 ? e / max : 0;
  // Span width grows with level so the range visibly widens.
  const spanPct = online ? 34 + Math.round(58 * Math.pow(t, 0.75)) : 28;
  const shards = online ? lerpInt(2, 14, Math.pow(t, 0.7)) : 0;
  const bobSeconds = 2.6 - t * 0.9;
  const shardSize = lerpInt(5, 9, t);
  return { spanPct, shards, bobSeconds, shardSize, effective: e, max, t };
}

/**
 * Unique Data Yield viz: brackets for steal qty min/max drift apart with level;
 * diamond shards of stolen data bob inside the widening span.
 * Not a grid (Disk), not lanes/packets (Bandwidth), not rings (Firewall).
 */
function DataYieldViz({
  level,
  online,
}: {
  level: number;
  online: boolean;
}) {
  const { spanPct, shards, bobSeconds, shardSize } = dataYieldVizParams(
    level,
    online,
  );

  return (
    <div
      className={styles.yieldStage}
      data-online={online ? "true" : "false"}
      data-shards={shards}
    >
      <div
        className={styles.yieldSpan}
        style={{ width: `${spanPct}%` }}
        data-online={online ? "true" : "false"}
      >
        <span className={styles.yieldBracket} data-side="min" />
        <span className={styles.yieldBracket} data-side="max" />
        <span className={styles.yieldBeam} data-on={online ? "true" : "false"} />
        {Array.from({ length: shards }, (_, i) => {
          const x = shards <= 1 ? 50 : 12 + (i * 76) / (shards - 1);
          const phase = (i % 5) * 0.22;
          const amp = 4 + (i % 3) * 2;
          return (
            <span
              key={i}
              className={styles.yieldShard}
              style={
                {
                  left: `${x}%`,
                  width: `${shardSize}px`,
                  height: `${shardSize}px`,
                  animationDelay: `${phase}s`,
                  animationDuration: `${bobSeconds + (i % 3) * 0.18}s`,
                  ["--yield-amp"]: `${amp}px`,
                } as CSSProperties
              }
            />
          );
        })}
      </div>
    </div>
  );
}

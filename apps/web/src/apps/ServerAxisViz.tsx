import { useEffect, useRef, useState, type RefObject } from "react";
import type { ServerAxisId } from "@h4ck/shared";
import styles from "./ServerAxisViz.module.css";

interface Props {
  axis: ServerAxisId;
  level: number;
  /** False until the first Disk purchase brings the node online. */
  hasServer: boolean;
}

/**
 * Visual detail ladders (declared for the report; not game balance).
 * Level bands: 0-1 sparse, 2-3 mid, 4-5 dense, 6+ richest.
 */
export function vizDetailTier(level: number): 0 | 1 | 2 | 3 {
  const n = Math.max(0, Math.floor(level));
  if (n <= 1) return 0;
  if (n <= 3) return 1;
  if (n <= 5) return 2;
  return 3;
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
          inView = entries.some((e) => e.isIntersecting);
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

function DiskViz({ tier, online }: { tier: number; online: boolean }) {
  // Columns of storage blocks that fill left→right with level.
  const cols = 4 + tier * 2; // 4 / 6 / 8 / 10
  const rows = 3;
  const filled = online ? Math.min(cols * rows, 2 + tier * 4 + Math.min(tier, 2)) : 0;

  return (
    <div className={styles.diskGrid} data-cols={cols}>
      {Array.from({ length: cols * rows }, (_, i) => {
        const on = i < filled;
        return (
          <span
            key={i}
            className={styles.diskBlock}
            data-on={on ? "true" : "false"}
            style={on ? { animationDelay: `${(i % cols) * 0.12 + Math.floor(i / cols) * 0.08}s` } : undefined}
          />
        );
      })}
    </div>
  );
}

function CpuViz({ tier, online }: { tier: number; online: boolean }) {
  // Core grid: 2×2 → 3×2 → 4×2 → 4×3 as tier rises.
  const cols = tier <= 0 ? 2 : tier === 1 ? 3 : 4;
  const rows = tier >= 3 ? 3 : 2;
  const cores = cols * rows;
  const lit = online ? cores : 0;

  return (
    <div className={styles.cpuGrid} data-cols={cols} data-rows={rows}>
      {Array.from({ length: cores }, (_, i) => (
        <span
          key={i}
          className={styles.cpuCore}
          data-on={i < lit ? "true" : "false"}
          style={{ animationDelay: `${i * 0.18}s` }}
        >
          <span className={styles.cpuPulse} />
        </span>
      ))}
      {tier >= 2 ? <span className={styles.cpuBus} aria-hidden="true" /> : null}
    </div>
  );
}

function BandwidthViz({ tier, online }: { tier: number; online: boolean }) {
  // Horizontal lanes with traveling packets.
  const lanes = 1 + tier; // 1…4
  const packetsPerLane = online ? 1 + Math.min(2, tier) : 0;

  return (
    <div className={styles.bwStage}>
      {Array.from({ length: lanes }, (_, lane) => (
        <div key={lane} className={styles.bwLane} data-online={online ? "true" : "false"}>
          <span className={styles.bwChannel} />
          {Array.from({ length: packetsPerLane }, (_, p) => (
            <span
              key={p}
              className={styles.bwPacket}
              style={{
                animationDelay: `${lane * 0.35 + p * (1.1 / Math.max(1, packetsPerLane))}s`,
                animationDuration: `${2.4 - tier * 0.35}s`,
              }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

function FirewallViz({ tier, online }: { tier: number; online: boolean }) {
  // Concentric shield layers + ember sparks at higher tiers.
  const rings = online ? 1 + tier : 0; // 0…4
  const sparks = online && tier >= 2 ? 2 + tier : 0;

  return (
    <div className={styles.fwStage}>
      <div className={styles.fwCore} data-on={online ? "true" : "false"} />
      {Array.from({ length: rings }, (_, i) => (
        <span
          key={i}
          className={styles.fwRing}
          style={{
            inset: `${6 + i * 7}%`,
            animationDelay: `${i * 0.28}s`,
          }}
        />
      ))}
      {sparks > 0
        ? Array.from({ length: sparks }, (_, i) => (
            <span
              key={`s-${i}`}
              className={styles.fwSpark}
              style={{
                left: `${12 + ((i * 37) % 76)}%`,
                animationDelay: `${i * 0.4}s`,
                animationDuration: `${1.8 + (i % 3) * 0.35}s`,
              }}
            />
          ))
        : null}
    </div>
  );
}

/**
 * Compact per-axis upgrade viz (fixed height ~64px).
 * Pure CSS motion; static detail under prefers-reduced-motion;
 * paused when off-screen or when the document is hidden.
 */
export function ServerAxisViz({ axis, level, hasServer }: Props) {
  const [ref, live] = useVizLive();
  const tier = vizDetailTier(level);
  const online = hasServer || axis === "memory";

  return (
    <div
      ref={ref}
      className={styles.viz}
      aria-hidden="true"
      data-server-axis-viz={axis}
      data-tier={tier}
      data-level={level}
      data-live={live ? "true" : "false"}
      data-online={online && (axis === "memory" || hasServer) ? "true" : "false"}
    >
      {axis === "memory" ? (
        <DiskViz tier={tier} online={hasServer || level > 0} />
      ) : null}
      {axis === "power" ? <CpuViz tier={tier} online={hasServer} /> : null}
      {axis === "speed" ? (
        <BandwidthViz tier={tier} online={hasServer} />
      ) : null}
      {axis === "security" ? (
        <FirewallViz tier={tier} online={hasServer} />
      ) : null}
    </div>
  );
}

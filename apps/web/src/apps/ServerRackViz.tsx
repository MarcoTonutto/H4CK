import type { ServerAxesLevels } from "@h4ck/shared";
import styles from "./ServerRackViz.module.css";

interface Props {
  hasServer: boolean;
  levels: ServerAxesLevels;
  /** Optional: lights a storage LED when backups exist */
  backupCount?: number;
}

/** Clamp visual tiers so late-game levels stay readable on mobile. */
function tier(level: number, max = 6): number {
  return Math.min(max, Math.max(0, level));
}

const PROC_LINES = [
  "sched · core",
  "irq · net",
  "fs · flush",
  "crypto · fw",
  "pipe · bw",
  "heap · disk",
  "watch · sec",
  "job · queue",
];

/**
 * Decorative rack that densifies with Disk / CPU / Bandwidth / Firewall levels.
 * Light CSS + SVG — pauses under prefers-reduced-motion.
 */
export function ServerRackViz({
  hasServer,
  levels,
  backupCount = 0,
}: Props) {
  const disk = hasServer ? Math.max(1, tier(levels.memoryLevel)) : 0;
  const cpu = hasServer ? tier(levels.powerLevel) : 0;
  const bw = hasServer ? tier(levels.speedLevel) : 0;
  const fw = hasServer ? tier(levels.securityLevel) : 0;

  const driveCount = hasServer ? 1 + disk : 1;
  const ledCount = hasServer ? 2 + cpu : 2;
  const cableCount = hasServer ? Math.max(1, bw) : 0;
  const processCount = hasServer ? Math.min(PROC_LINES.length, 2 + cpu) : 0;
  const shieldRings = fw;

  return (
    <div
      className={styles.viz}
      aria-hidden="true"
      data-server-rack-viz="true"
      data-online={hasServer ? "true" : "false"}
      data-disk={disk}
      data-cpu={cpu}
      data-bw={bw}
      data-fw={fw}
    >
      <div className={styles.rail} />
      <div className={styles.bay}>
        <div className={styles.bayTop}>
          <span className={styles.bayTag}>
            {hasServer ? "BAY-01 · PRIMARY" : "BAY-01 · EMPTY"}
          </span>
          <span className={styles.densityMeter} title="Visual density">
            <span
              className={styles.densityFill}
              style={{
                width: hasServer
                  ? `${Math.min(100, 18 + (disk + cpu + bw + fw) * 6)}%`
                  : "6%",
              }}
            />
          </span>
        </div>

        {/* Firewall rings — grow with security_level */}
        {shieldRings > 0 ? (
          <div className={styles.shields}>
            {Array.from({ length: shieldRings }, (_, i) => (
              <span
                key={`fw-${i}`}
                className={styles.shieldRing}
                style={{
                  inset: `${4 + i * 5}%`,
                  animationDelay: `${i * 0.35}s`,
                }}
              />
            ))}
            <span className={styles.shieldLock} />
          </div>
        ) : null}

        {/* Disk trays — grow with memory_level */}
        <div className={styles.drives}>
          {Array.from({ length: driveCount }, (_, i) => {
            const lit = hasServer && i < disk;
            return (
              <div
                key={`drive-${i}`}
                className={styles.drive}
                data-lit={lit ? "true" : "false"}
              >
                <span className={styles.driveFace}>
                  {Array.from({ length: 4 }, (_, s) => (
                    <span
                      key={s}
                      className={styles.driveSeg}
                      data-on={lit && s < Math.min(4, 1 + Math.floor(disk / 2)) ? "true" : "false"}
                    />
                  ))}
                </span>
                <span
                  className={styles.driveLed}
                  data-on={lit ? "true" : "false"}
                />
              </div>
            );
          })}
        </div>

        {/* CPU LED strip + vents */}
        <div className={styles.unitRow}>
          <div className={styles.ledStrip}>
            {Array.from({ length: ledCount }, (_, i) => (
              <span
                key={`led-${i}`}
                className={i % 3 === 2 ? styles.ledPulse : styles.led}
                data-on={hasServer && i < 2 + cpu ? "true" : "false"}
                style={{ animationDelay: `${i * 0.22}s` }}
              />
            ))}
          </div>
          <div className={styles.unitLabel}>
            <span className={styles.unitTitle}>
              {hasServer ? "NODE ONLINE" : "EMPTY SLOT"}
            </span>
            <span className={styles.unitAxes}>
              {hasServer
                ? `D${levels.memoryLevel} · C${levels.powerLevel} · B${levels.speedLevel} · F${levels.securityLevel}`
                : "awaiting first Disk"}
            </span>
          </div>
          <div className={styles.vents} />
        </div>

        {/* Backup bay accent */}
        <div className={styles.backupRow} data-has={backupCount > 0 ? "true" : "false"}>
          <span
            className={styles.led}
            data-on={backupCount > 0 ? "true" : "false"}
          />
          <span className={styles.backupLabel}>
            BACKUP · {backupCount > 0 ? `${backupCount} snap` : "idle"}
          </span>
        </div>

        {/* Bandwidth cables — grow with speed_level */}
        {cableCount > 0 ? (
          <svg
            className={styles.cables}
            viewBox="0 0 320 48"
            preserveAspectRatio="none"
          >
            {Array.from({ length: cableCount }, (_, i) => {
              const y = 8 + i * Math.min(7, 36 / cableCount);
              const bump = 10 + (i % 3) * 8;
              return (
                <path
                  key={`cable-${i}`}
                  className={styles.cablePath}
                  d={`M0 ${y} C 60 ${y - bump}, 120 ${y + bump}, 160 ${y} S 260 ${y - bump / 2}, 320 ${y}`}
                  style={{ animationDelay: `${i * 0.28}s` }}
                />
              );
            })}
          </svg>
        ) : (
          <div className={styles.cablesEmpty} />
        )}

        {/* Process ticker — denser with CPU */}
        {processCount > 0 ? (
          <div className={styles.procs}>
            {PROC_LINES.slice(0, processCount).map((line, i) => (
              <span
                key={line}
                className={styles.procLine}
                style={{ animationDelay: `${i * 0.4}s` }}
              >
                {line}
              </span>
            ))}
          </div>
        ) : (
          <div className={styles.procsGhost}>no active cores</div>
        )}
      </div>
      <div className={styles.rail} />
    </div>
  );
}

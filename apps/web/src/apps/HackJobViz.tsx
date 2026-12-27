import type { HackType } from "@h4ck/shared";
import styles from "./HackJobViz.module.css";

interface Props {
  hackType: HackType;
  /** Larger presentation used by the AIHelpers console. */
  expanded?: boolean;
}

const STEAL_COLS = [
  "A7F2\n09C1\nB4E8\n7C0D\nE91A\n2F44",
  "3D91\nFF0A\n72C6\n1B08\nA33E\n90DF",
  "DATA\nSTEAL\n·OK·\nCHUNK\nSEAL\nDONE",
  "0x1A\n0x9E\nDUMP\n0x44\n0xC7\n0x2B",
  "DISK\nCOPY\nHASH\nSYNC\nBUF·\nSAVE",
  "NODE\n→IN\nPIPE\nRAW·\nSTRM\nACK·",
  "SHADOW\n/etc\nmap·\ndedupe\nok··\nraid?",
  "trail\nscrub\npeer\ntunnel\nopen\n···",
];

const STEAL_LOG = [
  "> open tunnel :: peer",
  "> map fs shadow /etc/shadow*",
  "> chunk 0x4f2a → your Disk",
  "> dedupe + compress · ok",
  "> data saved · done",
  "> trail scrub · raid?",
];

const SCAM_TICKS = [
  "+$128.00 bait",
  "AUTH spoof · bank",
  "wire shadow · pending",
  "lure ack · victim",
  "+$512.40 staged",
  "route · offshore",
];

/**
 * Decorative loop visuals while a hack job runs.
 * Steal = matrix/exfil; Scam = spoof waveform; Disinfo = spinning globe.
 * Pure CSS/SVG — no heavy deps; pauses under prefers-reduced-motion.
 */
export function HackJobViz({ hackType, expanded = false }: Props) {
  const extra = expanded ? ` ${styles.expanded}` : "";
  if (hackType === "disinfo") {
    return (
      <div
        className={`${styles.viz} ${styles.disinfo}${extra}`}
        aria-hidden="true"
        data-hack-viz="disinfo"
      >
        <div className={styles.globeStage}>
          <div className={styles.globeHalo} />
          <div className={styles.globeSphere}>
            <div className={styles.globeGrid} />
            <div className={styles.globeMeridian} />
            <div className={styles.globeEquator} />
            <span className={styles.globePulse} />
            <span className={`${styles.globePulse} ${styles.globePulseLate}`} />
          </div>
          <div className={styles.globeBeam} />
          <div className={styles.globeBeamAlt} />
        </div>
        <div className={styles.globeLog}>
          <span style={{ animationDelay: "0s" }}>{"> lock nation vector"}</span>
          <span style={{ animationDelay: "0.45s" }}>
            {"> seed narrative data"}
          </span>
          <span style={{ animationDelay: "0.9s" }}>
            {"> public opinion · push"}
          </span>
          <span style={{ animationDelay: "1.35s" }}>
            {"> public desk · sync"}
          </span>
          <span style={{ animationDelay: "1.8s" }}>
            {"> ally list · update"}
          </span>
        </div>
      </div>
    );
  }

  if (hackType === "scam") {
    return (
      <div
        className={`${styles.viz} ${styles.scam}${extra}`}
        aria-hidden="true"
        data-hack-viz="scam"
      >
        <div className={styles.scamTop}>
          <svg
            className={styles.wave}
            viewBox="0 0 320 56"
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id="scamWaveFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#d4a24a" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#d4a24a" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path
              className={styles.waveFill}
              d="M0 32 C 20 8, 40 48, 60 28 S 100 10, 120 30 S 160 50, 180 26 S 220 6, 240 32 S 280 48, 300 22 S 320 36, 320 36 L 320 56 L 0 56 Z"
              fill="url(#scamWaveFill)"
            />
            <path
              className={styles.waveStroke}
              d="M0 32 C 20 8, 40 48, 60 28 S 100 10, 120 30 S 160 50, 180 26 S 220 6, 240 32 S 280 48, 300 22 S 320 36, 320 36"
              fill="none"
              stroke="#e8c878"
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
            />
            <path
              className={styles.waveStrokeAlt}
              d="M0 36 C 24 52, 48 12, 72 34 S 120 54, 144 28 S 192 8, 216 38 S 264 52, 288 20 S 320 40, 320 40"
              fill="none"
              stroke="#c45a3a"
              strokeWidth="1"
              strokeOpacity="0.7"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <div className={styles.lureGraph}>
            <span className={`${styles.node} ${styles.nodeYou}`}>YOU</span>
            <span className={styles.link} />
            <span className={`${styles.node} ${styles.nodeLure}`}>LURE</span>
            <span className={styles.link} />
            <span className={`${styles.node} ${styles.nodeMark}`}>MARK</span>
            <span className={styles.link} />
            <span className={`${styles.node} ${styles.nodeCash}`}>$</span>
          </div>
        </div>
        <div className={styles.ledger}>
          {SCAM_TICKS.map((line, i) => (
            <span
              key={line}
              className={styles.ledgerLine}
              style={{ animationDelay: `${i * 0.55}s` }}
            >
              {line}
            </span>
          ))}
        </div>
        <div className={styles.scamPulse} />
      </div>
    );
  }

  return (
    <div
      className={`${styles.viz} ${styles.steal}${extra}`}
      aria-hidden="true"
      data-hack-viz="steal"
    >
      <div className={styles.matrix}>
        {STEAL_COLS.map((col, i) => (
          <span
            key={`${col.slice(0, 8)}-${i}`}
            className={styles.matrixCol}
            style={{ animationDelay: `${(i % 4) * -0.7}s` }}
          >
            {col}
            {"\n"}
            {col}
          </span>
        ))}
        <div className={styles.scanline} />
      </div>
      <div className={styles.exfil}>
        <div className={styles.console}>
          {STEAL_LOG.map((line, i) => (
            <span
              key={line}
              className={styles.logLine}
              style={{ animationDelay: `${i * 0.45}s` }}
            >
              {line}
            </span>
          ))}
        </div>
        <div className={styles.siphon}>
          <span className={styles.siphonBox} />
          <span className={styles.siphonTrack}>
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className={styles.siphonDot}
                style={{ animationDelay: `${i * 0.4}s` }}
              />
            ))}
          </span>
          <span className={styles.siphonDrive} />
        </div>
      </div>
    </div>
  );
}

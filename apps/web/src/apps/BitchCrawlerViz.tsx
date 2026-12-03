import styles from "./BitchCrawlerViz.module.css";

export interface BitchCrawlerVizProps {
  /** Continuous scan must be on for the viz to show activity. */
  scanning: boolean;
  /** Continuous delete mode — changes palette + purge motion. */
  deleteMode: boolean;
  /** Holder counts; density scales with total discoveries. */
  people: number;
  companies?: number;
  nations?: number;
}

type Discovery = {
  id: string;
  x: number;
  y: number;
  delay: string;
  size: number;
  kind: "person" | "company" | "nation";
};

const SCAN_TICKS = [
  "probe · net map",
  "hash · holder id",
  "digest · pending",
  "mirror · copy?",
  "trace · peer",
  "index · refresh",
];

const DELETE_TICKS = [
  "PURGE · queue",
  "wipe · foreign",
  "scrub · backup?",
  "drop · packet",
  "seal · trail",
  "bill · 24h",
];

/** Deterministic pseudo-random in [0,1) from seed. */
function frac(n: number): number {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Map holder total → how many discovery blips to draw.
 * Sparse when clean; crowded when many people hold copies.
 */
export function discoveryDensity(totalHolders: number): number {
  if (totalHolders <= 0) return 2;
  if (totalHolders <= 3) return 3 + totalHolders;
  if (totalHolders <= 12) return 8 + Math.floor(totalHolders * 0.8);
  if (totalHolders <= 40) return 16 + Math.floor(totalHolders * 0.45);
  return Math.min(36, 28 + Math.floor((totalHolders - 40) * 0.15));
}

function buildDiscoveries(
  people: number,
  companies: number,
  nations: number,
): Discovery[] {
  const total = people + companies + nations;
  const count = discoveryDensity(total);
  const out: Discovery[] = [];

  for (let i = 0; i < count; i++) {
    const a = frac(i * 17.13 + total * 0.37);
    const b = frac(i * 9.71 + total * 1.1);
    // Keep blips inside the radar disc (polar-ish layout).
    const r = 12 + a * 34;
    const ang = b * Math.PI * 2;
    const x = 50 + Math.cos(ang) * r;
    const y = 50 + Math.sin(ang) * r * 0.78;
    const roll = frac(i * 3.3 + people);
    const kind: Discovery["kind"] =
      roll < people / Math.max(1, total)
        ? "person"
        : roll < (people + companies) / Math.max(1, total)
          ? "company"
          : "nation";
    out.push({
      id: `d-${i}`,
      x,
      y,
      delay: `${(frac(i * 5.5) * 2.4).toFixed(2)}s`,
      size: 4 + frac(i * 2.1) * 4,
      kind,
    });
  }
  return out;
}

/**
 * Legacy / choppy privacy-suite crawler viz (early-2010s AV feel).
 * Visible activity while scanning; delete mode swaps palette + purge motion;
 * density scales with holders who have the player's data.
 */
export function BitchCrawlerViz({
  scanning,
  deleteMode,
  people,
  companies = 0,
  nations = 0,
}: BitchCrawlerVizProps) {
  const total = people + companies + nations;
  const discoveries = buildDiscoveries(people, companies, nations);
  const ticks = deleteMode ? DELETE_TICKS : SCAN_TICKS;
  const densityLabel =
    total <= 0 ? "CLEAN" : total <= 5 ? "LOW" : total <= 20 ? "MID" : "HIGH";

  if (!scanning) {
    return (
      <div
        className={`${styles.viz} ${styles.idle}`}
        aria-hidden="true"
        data-bitch-crawler-viz="idle"
        data-scanning="false"
        data-delete={deleteMode ? "true" : "false"}
        data-holders={total}
      >
        <div className={styles.chromeRow}>
          <span className={styles.chromeTitle}>Crawler · Idle</span>
          <span className={styles.chromeMeta}>scan off</span>
        </div>
        <p className={styles.idleCopy}>Enable continuous scan to run probes.</p>
      </div>
    );
  }

  return (
    <div
      className={`${styles.viz} ${deleteMode ? styles.delete : styles.scan}`}
      aria-hidden="true"
      data-bitch-crawler-viz="active"
      data-scanning="true"
      data-delete={deleteMode ? "true" : "false"}
      data-holders={total}
      data-density={densityLabel.toLowerCase()}
    >
      <div className={styles.chromeRow}>
        <span className={styles.chromeTitle}>
          {deleteMode ? "Crawler · PURGE" : "Crawler · SCAN"}
        </span>
        <span className={styles.chromeMeta}>
          density {densityLabel} · {total} holder{total === 1 ? "" : "s"}
        </span>
      </div>

      <div className={styles.stage}>
        <div className={styles.radar}>
          <span className={styles.ring} data-r="1" />
          <span className={styles.ring} data-r="2" />
          <span className={styles.ring} data-r="3" />
          <span className={styles.crossH} />
          <span className={styles.crossV} />
          <span className={styles.sweep} />
          {deleteMode ? <span className={styles.purgeBeam} /> : null}
          {discoveries.map((d) => (
            <span
              key={d.id}
              className={styles.blip}
              data-kind={d.kind}
              data-purge={deleteMode ? "true" : "false"}
              style={{
                left: `${d.x}%`,
                top: `${d.y}%`,
                width: d.size,
                height: d.size,
                animationDelay: d.delay,
              }}
            />
          ))}
          <span className={styles.centerDot} />
        </div>

        <div className={styles.side}>
          <div className={styles.meter}>
            <span className={styles.meterLabel}>Noise</span>
            <span className={styles.meterTrack}>
              <span
                className={styles.meterFill}
                style={{
                  width: `${Math.min(96, 8 + total * 3.2)}%`,
                }}
              />
            </span>
          </div>
          <div className={styles.ticker}>
            {ticks.map((line, i) => (
              <span
                key={line}
                className={styles.tickLine}
                style={{ animationDelay: `${i * 0.45}s` }}
              >
                {line}
              </span>
            ))}
          </div>
          <div className={styles.counters}>
            <span data-band="people">P {people}</span>
            <span data-band="companies">C {companies}</span>
            <span data-band="nations">N {nations}</span>
          </div>
        </div>
      </div>

      <div className={styles.scanline} />
      <div className={styles.jitter} />
    </div>
  );
}

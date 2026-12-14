import {
  serverHubVizMaxLevel,
  type ServerAxisId,
} from "@h4ck/shared";
import { ServerAxisViz } from "./ServerAxisViz";
import styles from "./ServerHub.module.css";

const AXES: ServerAxisId[] = [
  "memory",
  "power",
  "speed",
  "security",
  "loot",
];

const LABELS: Record<ServerAxisId, string> = {
  memory: "Disk",
  power: "CPU",
  speed: "Bandwidth",
  security: "Firewall",
  loot: "Data Yield",
};

function bandLevel(
  axis: ServerAxisId,
  band: "low" | "mid" | "high" | "max",
): number {
  const max = serverHubVizMaxLevel(axis);
  if (band === "low") return Math.max(1, Math.round(max * 0.12));
  if (band === "mid") return Math.max(2, Math.round(max * 0.45));
  if (band === "high") return Math.max(3, Math.round(max * 0.78));
  return max;
}

const BANDS: {
  title: string;
  lead: string;
  band: "low" | "mid" | "high" | "max";
}[] = [
  {
    title: "Low detail",
    lead: "Early levels on each axis",
    band: "low",
  },
  {
    title: "Mid detail",
    lead: "Around half way to the 1 billion cost ceiling",
    band: "mid",
  },
  {
    title: "High detail",
    lead: "Near the ceiling, still growing",
    band: "high",
  },
  {
    title: "Max detail",
    lead: "Level where the next upgrade costs 1 billion (detail stops growing)",
    band: "max",
  },
];

/** DEV-only: `?smoke=serverhub-viz` - per-axis upgrade viz without API. */
export function ServerAxisVizSmoke() {
  return (
    <div className={styles.shell} data-app="serverhub">
      <header className={styles.header}>
        <div className={styles.brandBlock}>
          <p className={styles.brand}>ServerHub</p>
          <p className={styles.tagline}>Smoke · upgrade axis viz to 1 billion</p>
        </div>
      </header>
      <main className={styles.main}>
        <section className={styles.axes}>
          <h2 className={styles.axesTitle}>Empty · no server</h2>
          <p className={styles.axesLead}>
            Disk level 0 · other axes offline
          </p>
          <ul className={styles.axisList}>
            {AXES.map((axis) => (
              <li key={`empty-${axis}`} className={styles.axisCard}>
                <div className={styles.axisHead}>
                  <span className={styles.axisName}>{LABELS[axis]}</span>
                  <span className={styles.axisLevel}>Level 0</span>
                </div>
                <ServerAxisViz axis={axis} level={0} hasServer={false} />
                <button type="button" className={styles.axisBuy} disabled>
                  Preview only
                </button>
              </li>
            ))}
          </ul>
        </section>

        {BANDS.map((band) => (
          <section key={band.title} className={styles.axes}>
            <h2 className={styles.axesTitle}>{band.title}</h2>
            <p className={styles.axesLead}>{band.lead}</p>
            <ul className={styles.axisList}>
              {AXES.map((axis) => {
                const level = bandLevel(axis, band.band);
                const max = serverHubVizMaxLevel(axis);
                return (
                  <li key={`${band.title}-${axis}`} className={styles.axisCard}>
                    <div className={styles.axisHead}>
                      <span className={styles.axisName}>{LABELS[axis]}</span>
                      <span className={styles.axisLevel}>
                        Level {level} / max {max}
                      </span>
                    </div>
                    <ServerAxisViz
                      axis={axis}
                      level={level}
                      hasServer={true}
                    />
                    <button type="button" className={styles.axisBuy} disabled>
                      Preview only
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </main>
    </div>
  );
}

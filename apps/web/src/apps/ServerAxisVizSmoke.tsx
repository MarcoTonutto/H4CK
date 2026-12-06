import type { ServerAxisId } from "@h4ck/shared";
import { ServerAxisViz } from "./ServerAxisViz";
import styles from "./ServerHub.module.css";

const AXES: ServerAxisId[] = ["memory", "power", "speed", "security"];

const LABELS: Record<ServerAxisId, string> = {
  memory: "Disk",
  power: "CPU",
  speed: "Bandwidth",
  security: "Firewall",
};

const TIERS: { title: string; lead: string; level: number; hasServer: boolean }[] =
  [
    {
      title: "Low · level 1",
      lead: "Sparse detail (tier 0)",
      level: 1,
      hasServer: true,
    },
    {
      title: "Mid · level 3",
      lead: "Mid detail (tier 1)",
      level: 3,
      hasServer: true,
    },
    {
      title: "High · level 6",
      lead: "Richest detail (tier 3)",
      level: 6,
      hasServer: true,
    },
  ];

/** DEV-only: `?smoke=serverhub-viz` - per-axis upgrade viz without API. */
export function ServerAxisVizSmoke() {
  return (
    <div className={styles.shell} data-app="serverhub">
      <header className={styles.header}>
        <div className={styles.brandBlock}>
          <p className={styles.brand}>ServerHub</p>
          <p className={styles.tagline}>Smoke · upgrade axis viz</p>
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

        {TIERS.map((tier) => (
          <section key={tier.title} className={styles.axes}>
            <h2 className={styles.axesTitle}>{tier.title}</h2>
            <p className={styles.axesLead}>{tier.lead}</p>
            <ul className={styles.axisList}>
              {AXES.map((axis) => (
                <li key={`${tier.title}-${axis}`} className={styles.axisCard}>
                  <div className={styles.axisHead}>
                    <span className={styles.axisName}>{LABELS[axis]}</span>
                    <span className={styles.axisLevel}>
                      Level {tier.level}
                    </span>
                  </div>
                  <ServerAxisViz
                    axis={axis}
                    level={tier.level}
                    hasServer={tier.hasServer}
                  />
                  <button type="button" className={styles.axisBuy} disabled>
                    Preview only
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
    </div>
  );
}

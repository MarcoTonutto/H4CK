import type { HackType } from "@h4ck/shared";
import { AiHelperAttackViz } from "./AiHelperAttackViz";
import styles from "./H4CK.module.css";

const PREVIEWS: { hackType: HackType; label: string; progress: number }[] = [
  { hackType: "steal_data", label: "Steal data", progress: 42 },
  { hackType: "scam", label: "Scam", progress: 28 },
  { hackType: "spy", label: "Spy", progress: 35 },
  { hackType: "hidden_port", label: "Hidden Port", progress: 50 },
  { hackType: "sabotage", label: "Sabotage", progress: 64 },
  { hackType: "counter_hack", label: "Counter-hack", progress: 75 },
];

/** DEV-only: `?smoke=hack-viz` previews H4CK job loops without API. */
export function HackJobVizSmoke() {
  return (
    <div
      className={styles.shell}
      data-app="h4ck"
      style={{ position: "relative" }}
    >
      <header className={styles.header}>
        <div className={styles.brand}>
          <p className={styles.brandName}>H4CK</p>
          <p className={styles.brandSub}>Smoke · hack job viz</p>
        </div>
      </header>
      <main className={styles.main}>
        <section className={styles.panel} aria-live="polite">
          <h2 className={styles.panelTitle}>Active jobs</h2>
          <div className={styles.activeJobs}>
            {PREVIEWS.map(({ hackType, label, progress }) => (
              <article key={hackType} className={styles.activeJobCard}>
                <AiHelperAttackViz hackType={hackType} />
                <div className={styles.barTrack} aria-hidden="true">
                  <div
                    className={styles.barFill}
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className={styles.progress}>
                  {`> ${label}\n> target smoke-npc\n> progress ${progress}%`}
                </p>
              </article>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

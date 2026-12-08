import { HackJobViz } from "./HackJobViz";
import styles from "./H4CK.module.css";

/** DEV-only: `?smoke=hack-viz` — preview Steal + Scam job loops without API. */
export function HackJobVizSmoke() {
  return (
    <div className={styles.shell} data-app="h4ck" style={{ position: "relative" }}>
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
            <article className={styles.activeJobCard}>
              <HackJobViz hackType="steal_data" />
              <div className={styles.barTrack} aria-hidden="true">
                <div className={styles.barFill} style={{ width: "42%" }} />
              </div>
              <p className={styles.progress}>
                {`> Steal data\n> target smoke-npc\n> progress 42%`}
              </p>
            </article>
            <article className={styles.activeJobCard}>
              <HackJobViz hackType="scam" />
              <div className={styles.barTrack} aria-hidden="true">
                <div className={styles.barFill} style={{ width: "28%" }} />
              </div>
              <p className={styles.progress}>
                {`> SCAM\n> target smoke-mark\n> progress 28%`}
              </p>
            </article>
            <article className={styles.activeJobCard}>
              <HackJobViz hackType="disinfo" />
              <div className={styles.barTrack} aria-hidden="true">
                <div className={styles.barFill} style={{ width: "61%" }} />
              </div>
              <p className={styles.progress}>
                {`> Disinfo\n> target smoke-nation\n> progress 61%`}
              </p>
            </article>
          </div>
        </section>
      </main>
    </div>
  );
}

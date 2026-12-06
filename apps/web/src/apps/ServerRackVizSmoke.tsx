import type { ServerAxesLevels } from "@h4ck/shared";
import { ServerRackViz } from "./ServerRackViz";
import styles from "./ServerHub.module.css";

const EMPTY: ServerAxesLevels = {
  memoryLevel: 0,
  powerLevel: 0,
  speedLevel: 0,
  securityLevel: 0,
};

const STARTER: ServerAxesLevels = {
  memoryLevel: 1,
  powerLevel: 0,
  speedLevel: 0,
  securityLevel: 0,
};

const MID: ServerAxesLevels = {
  memoryLevel: 2,
  powerLevel: 3,
  speedLevel: 2,
  securityLevel: 2,
};

const HOT: ServerAxesLevels = {
  memoryLevel: 4,
  powerLevel: 6,
  speedLevel: 5,
  securityLevel: 6,
};

/** DEV-only: `?smoke=serverhub-viz` — density tiers without API. */
export function ServerRackVizSmoke() {
  return (
    <div className={styles.shell} data-app="serverhub">
      <header className={styles.header}>
        <div className={styles.brandBlock}>
          <p className={styles.brand}>ServerHub</p>
          <p className={styles.tagline}>Smoke · rack density viz</p>
        </div>
      </header>
      <main className={styles.main}>
        <section className={styles.axes}>
          <h2 className={styles.axesTitle}>Empty slot</h2>
          <p className={styles.axesLead}>No server · sparse rack</p>
          <ServerRackViz hasServer={false} levels={EMPTY} backupCount={0} />
        </section>
        <section className={styles.axes}>
          <h2 className={styles.axesTitle}>First Disk</h2>
          <p className={styles.axesLead}>Level 1 Disk · CPU / Bandwidth / Firewall base</p>
          <ServerRackViz hasServer levels={STARTER} backupCount={0} />
        </section>
        <section className={styles.axes}>
          <h2 className={styles.axesTitle}>Mid density</h2>
          <p className={styles.axesLead}>
            Disk 2 · CPU 3 · Bandwidth 2 · Firewall 2
          </p>
          <ServerRackViz hasServer levels={MID} backupCount={1} />
        </section>
        <section className={styles.axes}>
          <h2 className={styles.axesTitle}>Hot rack</h2>
          <p className={styles.axesLead}>
            Disk 4 · CPU 6 · Bandwidth 5 · Firewall 6
          </p>
          <ServerRackViz hasServer levels={HOT} backupCount={3} />
        </section>
      </main>
    </div>
  );
}

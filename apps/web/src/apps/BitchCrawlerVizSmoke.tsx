import { BitchCrawlerViz } from "./BitchCrawlerViz";
import styles from "./Bitch.module.css";

type Case = {
  title: string;
  lead: string;
  scanning: boolean;
  deleteMode: boolean;
  people: number;
  companies?: number;
  nations?: number;
};

const CASES: Case[] = [
  {
    title: "Few discoveries · delete OFF",
    lead: "Sparse radar · scan palette",
    scanning: true,
    deleteMode: false,
    people: 2,
  },
  {
    title: "Many discoveries · delete OFF",
    lead: "Crowded blips · density HIGH",
    scanning: true,
    deleteMode: false,
    people: 48,
  },
  {
    title: "Few discoveries · delete ON",
    lead: "Purge beam · low density",
    scanning: true,
    deleteMode: true,
    people: 3,
  },
  {
    title: "Many discoveries · delete ON",
    lead: "Dense purge · red suite",
    scanning: true,
    deleteMode: true,
    people: 52,
  },
];

/** DEV-only: `?smoke=bitch-crawler` — density + delete modes without API. */
export function BitchCrawlerVizSmoke() {
  return (
    <div className={styles.shell} data-app="bitch" data-smoke="bitch-crawler">
      <div className={styles.chrome}>
        <header className={styles.header}>
          <div className={styles.brandBlock}>
            <p className={styles.brand}>B.I.T.C.H.</p>
            <p className={styles.tagline}>Smoke · crawler viz</p>
          </div>
        </header>
        <nav className={styles.menubar} aria-label="Smoke menu">
          <span className={styles.menuItem} data-active="true">
            Crawler
          </span>
        </nav>
      </div>
      <div className={styles.body}>
        {CASES.map((c) => (
          <section key={c.title} className={styles.panel}>
            <h2 className={styles.panelTitle}>{c.title}</h2>
            <p className={styles.panelCopy}>{c.lead}</p>
            <div style={{ marginTop: 8 }}>
              <BitchCrawlerViz
                scanning={c.scanning}
                deleteMode={c.deleteMode}
                people={c.people}
                companies={c.companies ?? 0}
                nations={c.nations ?? 0}
              />
            </div>
          </section>
        ))}
      </div>
      <footer className={styles.statusBar}>
        <span className={styles.statusLeft}>
          <span className={styles.statusLed} data-on="true" aria-hidden="true" />
          Smoke: bitch-crawler
        </span>
        <span>B.I.T.C.H. Privacy Suite 2010</span>
      </footer>
    </div>
  );
}

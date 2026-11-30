import styles from "./Dock.module.css";

interface DockProps {
  onHome: () => void;
}

export function Dock({ onHome }: DockProps) {
  return (
    <nav className={styles.dock} aria-label="System dock">
      <button type="button" className={styles.homeBtn} onClick={onHome}>
        Home
      </button>
      <span className={styles.hint}>Stub apps — install via Store later</span>
    </nav>
  );
}

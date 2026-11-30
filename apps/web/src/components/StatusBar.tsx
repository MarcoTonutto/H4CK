import styles from "./StatusBar.module.css";

interface StatusBarProps {
  clockLabel: string;
  clockSynced: boolean;
}

export function StatusBar({ clockLabel, clockSynced }: StatusBarProps) {
  return (
    <header className={styles.bar} role="banner">
      <div className={styles.brand}>H4CK</div>
      <div
        className={styles.clock}
        title={clockSynced ? "Global game clock (UTC)" : "Syncing clock…"}
        aria-live="polite"
      >
        {clockLabel}
      </div>
      <div className={styles.spacer} aria-hidden="true" />
    </header>
  );
}

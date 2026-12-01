import styles from "./Dock.module.css";

interface DockProps {
  onHome: () => void;
}

export function Dock({ onHome }: DockProps) {
  return (
    <nav className={styles.dock} aria-label="System dock">
      <button
        type="button"
        className={styles.homeBtn}
        onClick={onHome}
        aria-label="Home"
        title="Home"
      >
        <svg
          className={styles.homeIcon}
          viewBox="0 0 24 24"
          width="22"
          height="22"
          aria-hidden="true"
          focusable="false"
        >
          <path
            fill="currentColor"
            d="M12 3.2 3.8 10.2c-.3.25-.3.7 0 .95l.7.6c.25.2.6.2.85 0L12 6.9l6.65 4.85c.25.2.6.2.85 0l.7-.6c.3-.25.3-.7 0-.95L12 3.2Z"
          />
          <path
            fill="currentColor"
            d="M6.5 11.2V19c0 .55.45 1 1 1h3.2v-4.2c0-.55.45-1 1-1h.6c.55 0 1 .45 1 1V20H17c.55 0 1-.45 1-1v-7.8l-6-4.4-5.5 4.4Z"
          />
        </svg>
      </button>
    </nav>
  );
}

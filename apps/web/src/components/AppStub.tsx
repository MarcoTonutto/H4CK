import { OS_APPS, type OsAppId } from "@h4ck/shared";
import styles from "./AppStub.module.css";

interface AppStubProps {
  appId: OsAppId;
  onClose: () => void;
}

export function AppStub({ appId, onClose }: AppStubProps) {
  const app = OS_APPS[appId];

  return (
    <div className={styles.shell} data-app={appId} role="dialog" aria-modal="true">
      <header className={styles.header}>
        <button
          type="button"
          className={styles.back}
          onClick={onClose}
          aria-label="Home"
        >
          ← Home
        </button>
        <h1 className={styles.title}>{app.name}</h1>
      </header>
      <main className={styles.body}>
        <p className={styles.lead}>Coming soon in a later alpha slice.</p>
        <p className={styles.copy}>
          This is a stub surface. Game state stays on the server. Opening this
          app does nothing authoritative yet.
        </p>
      </main>
    </div>
  );
}

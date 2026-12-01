import { useEffect, useState } from "react";
import styles from "./PoliceLockOverlay.module.css";

interface Props {
  lockUntil: string;
}

function formatRemaining(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function PoliceLockOverlay({ lockUntil }: Props) {
  const [remainingMs, setRemainingMs] = useState(() =>
    Math.max(0, new Date(lockUntil).getTime() - Date.now()),
  );

  useEffect(() => {
    const end = new Date(lockUntil).getTime();
    const tick = () => setRemainingMs(Math.max(0, end - Date.now()));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [lockUntil]);

  return (
    <div className={styles.banner} role="status" aria-live="polite">
      <div className={styles.copy}>
        <p className={styles.title}>Police lock</p>
        <p className={styles.sub}>
          Tools offline. UserFaces chat still works.
        </p>
      </div>
      <div className={styles.countdown} aria-label="Lock countdown">
        {formatRemaining(remainingMs)}
      </div>
    </div>
  );
}

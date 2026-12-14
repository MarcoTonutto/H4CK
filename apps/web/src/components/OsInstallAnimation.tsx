import { useEffect, useRef, useState } from "react";
import styles from "./OsInstallAnimation.module.css";

const INSTALL_LINES = [
  "Mounting rootfs…",
  "Seeding entropy pool…",
  "Linking UserFaces identity…",
  "Wiring session cookie…",
  "Patching kernel modules…",
  "Calibrating interception noise…",
  "Bootstrapping home grid…",
  "OS ready.",
] as const;

const TOTAL_MS = 4200;

interface OsInstallAnimationProps {
  onDone: () => void;
}

export function OsInstallAnimation({ onDone }: OsInstallAnimationProps) {
  const [progress, setProgress] = useState(0);
  const [lineIndex, setLineIndex] = useState(0);
  const doneRef = useRef(false);
  const startedAt = useRef(Date.now());
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const tick = window.setInterval(() => {
      const elapsed = Date.now() - startedAt.current;
      const next = Math.min(100, Math.round((elapsed / TOTAL_MS) * 100));
      setProgress(next);
      const idx = Math.min(
        INSTALL_LINES.length - 1,
        Math.floor((elapsed / TOTAL_MS) * INSTALL_LINES.length),
      );
      setLineIndex(idx);
      if (elapsed >= TOTAL_MS) {
        window.clearInterval(tick);
        if (!doneRef.current) {
          doneRef.current = true;
          onDoneRef.current();
        }
      }
    }, 50);
    return () => window.clearInterval(tick);
  }, []);

  function skip() {
    if (doneRef.current) return;
    doneRef.current = true;
    setProgress(100);
    setLineIndex(INSTALL_LINES.length - 1);
    onDoneRef.current();
  }

  return (
    <button
      type="button"
      className={styles.overlay}
      onClick={skip}
      aria-label="Skip installation animation"
    >
      <div className={styles.panel} aria-live="polite">
        <p className={styles.eyebrow}>Installing OS</p>
        <h2 className={styles.title}>First boot</h2>
        <p className={styles.line}>{INSTALL_LINES[lineIndex]}</p>
        <div
          className={styles.track}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
        >
          <div className={styles.bar} style={{ width: `${progress}%` }} />
        </div>
        <p className={styles.hint}>Tap anywhere to skip</p>
      </div>
    </button>
  );
}

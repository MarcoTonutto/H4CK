import { useEffect, useRef, useState } from "react";
import styles from "./OsInstallAnimation.module.css";

const BOOT_LINES = [
  "Powering on…",
  "Checking firmware…",
  "Loading kernel…",
  "Mounting volumes…",
  "Starting services…",
  "Desktop ready.",
] as const;

const LAUNCH_LINES = [
  "Linking UserFaces identity…",
  "Wiring session cookie…",
  "Patching kernel modules…",
  "Calibrating interception noise…",
  "Bootstrapping home grid…",
  "OS ready.",
] as const;

const TOTAL_MS = 3600;

export type OsInstallAnimationMode = "boot" | "firstLaunch";

interface OsInstallAnimationProps {
  mode: OsInstallAnimationMode;
  onDone: () => void;
}

export function OsInstallAnimation({ mode, onDone }: OsInstallAnimationProps) {
  const lines = mode === "boot" ? BOOT_LINES : LAUNCH_LINES;
  const [progress, setProgress] = useState(0);
  const [lineIndex, setLineIndex] = useState(0);
  const doneRef = useRef(false);
  const startedAt = useRef(Date.now());
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    doneRef.current = false;
    startedAt.current = Date.now();
    setProgress(0);
    setLineIndex(0);
    const tick = window.setInterval(() => {
      const elapsed = Date.now() - startedAt.current;
      const next = Math.min(100, Math.round((elapsed / TOTAL_MS) * 100));
      setProgress(next);
      const idx = Math.min(
        lines.length - 1,
        Math.floor((elapsed / TOTAL_MS) * lines.length),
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
  }, [mode, lines.length]);

  function skip() {
    if (doneRef.current) return;
    doneRef.current = true;
    setProgress(100);
    setLineIndex(lines.length - 1);
    onDoneRef.current();
  }

  return (
    <button
      type="button"
      className={styles.overlay}
      onClick={skip}
      aria-label={
        mode === "boot"
          ? "Skip OS boot animation"
          : "Skip first launch animation"
      }
    >
      <div className={styles.panel} aria-live="polite">
        <p className={styles.eyebrow}>
          {mode === "boot" ? "Booting OS" : "First launch"}
        </p>
        <h2 className={styles.title}>
          {mode === "boot" ? "System start" : "Installing home"}
        </h2>
        <p className={styles.line}>{lines[lineIndex]}</p>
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

import type { CSSProperties, ReactNode } from "react";
import styles from "./Loading.module.css";

interface SpinnerProps {
  className?: string;
  size?: number;
  label?: string;
}

export function Spinner({ className, size = 16, label }: SpinnerProps) {
  return (
    <svg
      className={[styles.spinner, className].filter(Boolean).join(" ")}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      role={label ? "status" : "presentation"}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
    >
      <path d="M12 3a9 9 0 1 1-9 9" />
    </svg>
  );
}

interface BusyLabelProps {
  busy: boolean;
  idle: ReactNode;
  pending?: ReactNode;
  className?: string;
}

/** Button label that swaps to a spinner + pending text while a request runs. */
export function BusyLabel({
  busy,
  idle,
  pending = "Working…",
  className,
}: BusyLabelProps) {
  if (!busy) return <>{idle}</>;
  return (
    <span className={[styles.busyLabel, className].filter(Boolean).join(" ")}>
      <Spinner size={14} />
      {pending}
    </span>
  );
}

interface LoadingBlockProps {
  label?: string;
  className?: string;
  size?: number;
}

export function LoadingBlock({
  label = "Loading…",
  className,
  size = 22,
}: LoadingBlockProps) {
  return (
    <div
      className={[styles.block, className].filter(Boolean).join(" ")}
      role="status"
      aria-live="polite"
    >
      <Spinner size={size} label={label} />
      {label ? <p className={styles.blockLabel}>{label}</p> : null}
    </div>
  );
}

type SkeletonTone = "line" | "row" | "bubble" | "chart";

interface SkeletonProps {
  lines?: number;
  tone?: SkeletonTone;
  className?: string;
  widths?: Array<string | number>;
}

export function Skeleton({
  lines = 3,
  tone = "line",
  className,
  widths,
}: SkeletonProps) {
  const count = Math.max(1, lines);
  return (
    <div
      className={[styles.skeletonStack, className].filter(Boolean).join(" ")}
      aria-hidden="true"
    >
      {Array.from({ length: count }, (_, i) => {
        const width = widths?.[i];
        const style: CSSProperties | undefined =
          width === undefined
            ? undefined
            : { width: typeof width === "number" ? `${width}%` : width };
        return (
          <span
            key={i}
            className={styles.skeletonLine}
            data-tone={tone === "line" ? undefined : tone}
            style={style}
          />
        );
      })}
    </div>
  );
}

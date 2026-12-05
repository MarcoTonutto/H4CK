import type { HackEstimateBand, HackTargetEstimate } from "@h4ck/shared";
import { hackEstimateBands } from "@h4ck/shared";
import styles from "./HackEstimateIcons.module.css";

/** Compact duration for tooltips: `1d 3h 32m` (omit leading zero units). */
function formatDurationMs(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const days = Math.floor(totalSec / 86_400);
  const hours = Math.floor((totalSec % 86_400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0 || days > 0) parts.push(`${hours}h`);
  parts.push(`${minutes}m`);
  return parts.join(" ");
}

function etaBandWord(band: HackEstimateBand): string {
  if (band === "green") return "short";
  if (band === "yellow") return "medium";
  return "long";
}

function successBandWord(band: HackEstimateBand): string {
  if (band === "green") return "high";
  if (band === "yellow") return "medium";
  return "low";
}

function ClockGlyph({ band }: { band: HackEstimateBand }) {
  return (
    <svg
      className={styles.glyph}
      viewBox="0 0 16 16"
      width="14"
      height="14"
      aria-hidden="true"
      focusable="false"
    >
      <circle
        cx="8"
        cy="8"
        r="6.25"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      {/* Hand angle encodes band without relying on color alone. */}
      <line
        x1="8"
        y1="8"
        x2={band === "green" ? "8" : band === "yellow" ? "11.2" : "5.2"}
        y2={band === "green" ? "4.5" : band === "yellow" ? "8" : "11.5"}
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function SuccessGlyph({ band }: { band: HackEstimateBand }) {
  return (
    <svg
      className={styles.glyph}
      viewBox="0 0 16 16"
      width="14"
      height="14"
      aria-hidden="true"
      focusable="false"
    >
      <circle
        cx="8"
        cy="8"
        r="6.25"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <circle
        cx="8"
        cy="8"
        r={band === "green" ? "3.5" : band === "yellow" ? "2.2" : "1.1"}
        fill="currentColor"
      />
    </svg>
  );
}

/**
 * Time + success icons for a target row.
 * Uses the Steal baseline estimate (target is chosen before hack type).
 */
export function HackEstimateIcons({
  estimate,
}: {
  estimate: HackTargetEstimate | null | undefined;
}) {
  if (!estimate) return null;

  const bands = hackEstimateBands({
    durationMs: estimate.durationMs,
    successChance: estimate.successChance,
  });
  const durationLabel = formatDurationMs(estimate.durationMs);
  const successPct = Math.round(estimate.successChance * 100);
  const etaTitle = `ETA ${durationLabel} (${etaBandWord(bands.eta)})`;
  const successTitle = `Success ~${successPct}% (${successBandWord(bands.success)})`;

  return (
    <span className={styles.row} aria-hidden={false}>
      <span
        className={styles.icon}
        data-band={bands.eta}
        title={etaTitle}
        aria-label={etaTitle}
        role="img"
      >
        <ClockGlyph band={bands.eta} />
      </span>
      <span
        className={styles.icon}
        data-band={bands.success}
        title={successTitle}
        aria-label={successTitle}
        role="img"
      >
        <SuccessGlyph band={bands.success} />
      </span>
    </span>
  );
}

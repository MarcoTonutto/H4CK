import { useId, useMemo } from "react";
import type { BalancePoint } from "@h4ck/shared";
import styles from "./CashflowChart.module.css";

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function shortDayLabel(dayUtc: string): string {
  const [, month, day] = dayUtc.split("-");
  return `${month}/${day}`;
}

interface Props {
  points: BalancePoint[];
  /** Accessible name for the plot. */
  ariaLabel?: string;
  /** Optional end-balance line under the plot. */
  showEndBalance?: boolean;
  /** Legend label for the series (default Balance). */
  seriesLabel?: string;
  /** Prefix for the end-value caption (default "End balance"). */
  endLabel?: string;
}

const VIEW_W = 320;
const VIEW_H = 148;
const PAD_L = 8;
const PAD_R = 8;
const PAD_T = 12;
const PAD_B = 28;

/**
 * Classic single-series line chart: account balance over time.
 * The stroke draws in via CSS pathLength animation.
 */
export function CashflowChart({
  points,
  ariaLabel = "Account balance over time",
  showEndBalance = true,
  seriesLabel = "Balance",
  endLabel = "End balance",
}: Props) {
  const gradId = useId().replace(/:/g, "");

  const geometry = useMemo(() => {
    if (points.length === 0) return null;

    const balances = points.map((p) => p.balance);
    let minB = Math.min(...balances);
    let maxB = Math.max(...balances);
    if (minB === maxB) {
      const pad = Math.max(1, Math.abs(minB) * 0.05);
      minB -= pad;
      maxB += pad;
    }

    const plotW = VIEW_W - PAD_L - PAD_R;
    const plotH = VIEW_H - PAD_T - PAD_B;
    const n = points.length;
    const xAt = (i: number) =>
      n === 1 ? PAD_L + plotW / 2 : PAD_L + (i / (n - 1)) * plotW;
    const yAt = (balance: number) =>
      PAD_T + ((maxB - balance) / (maxB - minB)) * plotH;

    const coords = points.map((p, i) => ({
      x: xAt(i),
      y: yAt(p.balance),
      point: p,
    }));

    const lineD = coords
      .map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(2)} ${c.y.toFixed(2)}`)
      .join(" ");

    // Area under the line for a subtle fill (closes to baseline).
    const baseline = PAD_T + plotH;
    const areaD =
      `${lineD} L${coords[coords.length - 1]!.x.toFixed(2)} ${baseline}` +
      ` L${coords[0]!.x.toFixed(2)} ${baseline} Z`;

    // Tick labels: first, middle (if enough), last unique days.
    const tickIdx: number[] = [];
    if (n === 1) tickIdx.push(0);
    else if (n === 2) tickIdx.push(0, 1);
    else {
      tickIdx.push(0, Math.floor((n - 1) / 2), n - 1);
    }
    const ticks = tickIdx.map((i) => ({
      x: coords[i]!.x,
      label: shortDayLabel(points[i]!.dayUtc),
    }));

    return { coords, lineD, areaD, ticks, endBalance: points[n - 1]!.balance };
  }, [points]);

  if (!geometry) return null;

  return (
    <div className={styles.wrap}>
      <div className={styles.legend} aria-hidden="true">
        <span className={styles.legendItem}>
          <span className={`${styles.swatch} ${styles.swatchLine}`} />
          {seriesLabel}
        </span>
      </div>
      <div className={styles.plot} role="img" aria-label={ariaLabel}>
        <svg
          className={styles.svg}
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          preserveAspectRatio="xMidYMid meet"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`fill-${gradId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1f6b4f" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#1f6b4f" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <line
            className={styles.baseline}
            x1={PAD_L}
            y1={VIEW_H - PAD_B}
            x2={VIEW_W - PAD_R}
            y2={VIEW_H - PAD_B}
          />
          <path
            className={styles.area}
            d={geometry.areaD}
            fill={`url(#fill-${gradId})`}
          />
          <path className={styles.line} d={geometry.lineD} pathLength={1} />
          {geometry.coords.map((c) => (
            <circle
              key={`${c.point.at}-${c.point.balance}`}
              className={styles.dot}
              cx={c.x}
              cy={c.y}
              r={2.5}
            >
              <title>
                {c.point.dayUtc}: {formatMoney(c.point.balance)}
              </title>
            </circle>
          ))}
          {geometry.ticks.map((t) => (
            <text
              key={`${t.x}-${t.label}`}
              className={styles.tick}
              x={t.x}
              y={VIEW_H - 8}
              textAnchor="middle"
            >
              {t.label}
            </text>
          ))}
        </svg>
      </div>
      {showEndBalance ? (
        <p className={styles.totals}>
          {endLabel}: {formatMoney(geometry.endBalance)}
        </p>
      ) : null}
    </div>
  );
}

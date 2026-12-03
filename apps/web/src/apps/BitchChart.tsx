import { useId, useMemo } from "react";
import type { BitchHolderSnapshot } from "@h4ck/shared";
import styles from "./BitchChart.module.css";

interface Props {
  points: BitchHolderSnapshot[];
  ariaLabel?: string;
}

const VIEW_W = 360;
const VIEW_H = 200;
const PAD_L = 36;
const PAD_R = 72;
const PAD_T = 14;
const PAD_B = 28;

const BANDS = [
  { key: "people" as const, label: "People", color: "#2f6fb3" },
  { key: "companies" as const, label: "Companies", color: "#c47a1a" },
  { key: "nations" as const, label: "Nations", color: "#2e8b3a" },
];

function shortDayLabel(dayUtc: string): string {
  const [, month, day] = dayUtc.split("-");
  return `${month}/${day}`;
}

/**
 * Stacked area chart — Our World in Data / population-infographic style.
 * Bottom→top bands: people, companies, nations.
 */
export function BitchChart({
  points,
  ariaLabel = "Holders of your data over time",
}: Props) {
  const gradId = useId().replace(/:/g, "");

  const geometry = useMemo(() => {
    if (points.length === 0) return null;

    const totals = points.map(
      (p) => p.people + p.companies + p.nations,
    );
    let maxY = Math.max(...totals, 1);
    // Nice headroom
    maxY = Math.max(1, Math.ceil(maxY * 1.08));

    const plotW = VIEW_W - PAD_L - PAD_R;
    const plotH = VIEW_H - PAD_T - PAD_B;
    const n = points.length;
    const xAt = (i: number) =>
      n === 1 ? PAD_L + plotW / 2 : PAD_L + (i / (n - 1)) * plotW;
    const yAt = (value: number) =>
      PAD_T + ((maxY - value) / maxY) * plotH;

    const stack = points.map((p, i) => {
      const y0 = 0;
      const y1 = p.people;
      const y2 = y1 + p.companies;
      const y3 = y2 + p.nations;
      return {
        x: xAt(i),
        people: { lo: yAt(y0), hi: yAt(y1) },
        companies: { lo: yAt(y1), hi: yAt(y2) },
        nations: { lo: yAt(y2), hi: yAt(y3) },
        total: y3,
      };
    });

    function areaPath(
      band: "people" | "companies" | "nations",
    ): string {
      const top = stack
        .map((s, i) => `${i === 0 ? "M" : "L"}${s.x.toFixed(2)} ${s[band].hi.toFixed(2)}`)
        .join(" ");
      const bottom = [...stack]
        .reverse()
        .map((s) => `L${s.x.toFixed(2)} ${s[band].lo.toFixed(2)}`)
        .join(" ");
      return `${top} ${bottom} Z`;
    }

    const gridYs = Array.from({ length: 5 }, (_, i) => {
      const v = (maxY / 4) * i;
      return { y: yAt(v), label: String(Math.round(v)) };
    });

    const tickIdx: number[] = [];
    if (n === 1) tickIdx.push(0);
    else if (n === 2) tickIdx.push(0, 1);
    else tickIdx.push(0, Math.floor((n - 1) / 2), n - 1);
    const ticks = tickIdx.map((i) => ({
      x: stack[i]!.x,
      label: shortDayLabel(points[i]!.dayUtc),
    }));

    const last = points[n - 1]!;
    const lastTotal = last.people + last.companies + last.nations;
    const endLabels = BANDS.map((b) => {
      const val = last[b.key];
      const mid =
        (stack[n - 1]![b.key].lo + stack[n - 1]![b.key].hi) / 2;
      const pct = lastTotal > 0 ? Math.round((val / lastTotal) * 1000) / 10 : 0;
      return {
        ...b,
        y: mid,
        value: val,
        pct,
        show: val > 0 || b.key === "people",
      };
    });

    return {
      areas: BANDS.map((b) => ({
        key: b.key,
        color: b.color,
        d: areaPath(b.key),
      })),
      gridYs,
      ticks,
      endLabels,
      last,
      lastTotal,
    };
  }, [points]);

  if (!geometry) {
    return (
      <div className={styles.empty}>
        No scan history yet. Leave scan on to build the chart.
      </div>
    );
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.legend} aria-hidden="true">
        {BANDS.map((b) => (
          <span key={b.key} className={styles.legendItem}>
            <span
              className={styles.swatch}
              style={{ background: b.color }}
            />
            {b.label}
          </span>
        ))}
      </div>
      <div className={styles.plot}>
        <svg
          className={styles.svg}
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          role="img"
          aria-label={ariaLabel}
        >
          <defs>
            {BANDS.map((b) => (
              <linearGradient
                key={b.key}
                id={`${gradId}-${b.key}`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="0%" stopColor={b.color} stopOpacity="0.95" />
                <stop offset="100%" stopColor={b.color} stopOpacity="0.55" />
              </linearGradient>
            ))}
          </defs>
          {geometry.gridYs.map((g) => (
            <g key={g.label}>
              <line
                x1={PAD_L}
                x2={VIEW_W - PAD_R}
                y1={g.y}
                y2={g.y}
                className={styles.grid}
              />
              <text
                x={PAD_L - 6}
                y={g.y + 3}
                textAnchor="end"
                className={styles.axis}
              >
                {g.label}
              </text>
            </g>
          ))}
          {geometry.areas.map((a) => (
            <path
              key={a.key}
              d={a.d}
              fill={`url(#${gradId}-${a.key})`}
              className={styles.band}
            />
          ))}
          {geometry.ticks.map((t) => (
            <text
              key={t.label + t.x}
              x={t.x}
              y={VIEW_H - 8}
              textAnchor="middle"
              className={styles.tick}
            >
              {t.label}
            </text>
          ))}
          {geometry.endLabels
            .filter((l) => l.show)
            .map((l) => (
              <g key={l.key}>
                <circle
                  cx={VIEW_W - PAD_R + 10}
                  cy={l.y}
                  r={3.5}
                  fill={l.color}
                />
                <text
                  x={VIEW_W - PAD_R + 18}
                  y={l.y + 3.5}
                  className={styles.endLabel}
                  fill={l.color}
                >
                  {l.label} {l.pct}%
                </text>
              </g>
            ))}
        </svg>
      </div>
      <p className={styles.totals}>
        Latest · people {geometry.last.people} · companies{" "}
        {geometry.last.companies} · nations {geometry.last.nations}
        {geometry.lastTotal === 0 ? " · (alpha: people only)" : ""}
      </p>
    </div>
  );
}

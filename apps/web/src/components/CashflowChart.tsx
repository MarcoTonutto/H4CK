import type { CashflowDay } from "@h4ck/shared";
import styles from "./CashflowChart.module.css";

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function shortDayLabel(dayUtc: string): string {
  const [, month, day] = dayUtc.split("-");
  return `${month}/${day}`;
}

interface Props {
  days: CashflowDay[];
  /** Accessible name for the plot. */
  ariaLabel?: string;
  incomeLabel?: string;
  expensesLabel?: string;
  /** Optional totals line under the plot. */
  showTotals?: boolean;
}

/**
 * Dual-series daily bar chart: income vs expenses over time.
 */
export function CashflowChart({
  days,
  ariaLabel = "Income and expenses over time",
  incomeLabel = "Income",
  expensesLabel = "Expenses",
  showTotals = true,
}: Props) {
  const maxValue = Math.max(
    1,
    ...days.map((d) => Math.max(d.income, d.expenses)),
  );

  const totals = days.reduce(
    (acc, day) => {
      acc.income += day.income;
      acc.expenses += day.expenses;
      return acc;
    },
    { income: 0, expenses: 0 },
  );

  return (
    <div className={styles.wrap}>
      <div className={styles.legend} aria-hidden="true">
        <span className={styles.legendItem}>
          <span className={`${styles.swatch} ${styles.swatchIn}`} />
          {incomeLabel}
        </span>
        <span className={styles.legendItem}>
          <span className={`${styles.swatch} ${styles.swatchOut}`} />
          {expensesLabel}
        </span>
      </div>
      <div className={styles.plot} role="img" aria-label={ariaLabel}>
        <div className={styles.bars} aria-hidden="true">
          {days.map((day) => {
            const inPct =
              day.income > 0 ? Math.max(4, (day.income / maxValue) * 100) : 0;
            const outPct =
              day.expenses > 0
                ? Math.max(4, (day.expenses / maxValue) * 100)
                : 0;
            return (
              <div key={day.dayUtc} className={styles.dayCol}>
                <div className={styles.dayBars}>
                  <span
                    className={`${styles.bar} ${styles.barIn}`}
                    style={{ height: `${inPct}%` }}
                    title={`${day.dayUtc} ${incomeLabel} +${formatMoney(day.income)}`}
                  />
                  <span
                    className={`${styles.bar} ${styles.barOut}`}
                    style={{ height: `${outPct}%` }}
                    title={`${day.dayUtc} ${expensesLabel} -${formatMoney(day.expenses)}`}
                  />
                </div>
                <span className={styles.tick}>{shortDayLabel(day.dayUtc)}</span>
              </div>
            );
          })}
        </div>
      </div>
      {showTotals ? (
        <p className={styles.totals}>
          Shown period: +{formatMoney(totals.income)} in · -
          {formatMoney(totals.expenses)} out
        </p>
      ) : null}
    </div>
  );
}

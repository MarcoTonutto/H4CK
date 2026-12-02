import { useCallback, useEffect, useMemo, useState } from "react";
import {
  aggregateCashflowByDay,
  type BankSummaryResponse,
  type CashflowDay,
  type LedgerEntry,
} from "@h4ck/shared";
import { fetchBank, topUpDevBank } from "../api/client";
import { BusyLabel, LoadingBlock, Skeleton } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./MoneyBank.module.css";

interface Props {
  onClose: () => void;
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function kindLabel(kind: string): string {
  if (kind === "salary_full") return "Salary";
  if (kind === "salary_partial") return "Absence salary";
  if (kind === "store_install") return "Store install";
  if (kind === "server_purchase") return "Server";
  if (kind === "server_upgrade") return "Server upgrade";
  if (kind === "backup") return "Backup";
  if (kind === "scam_loot") return "Scam loot";
  if (kind === "scam_loss") return "Scam loss";
  if (kind === "npc_data_sale") return "Data sale";
  if (kind === "market_sale") return "Market sale";
  if (kind === "market_buy") return "Market buy";
  if (kind === "company_found") return "Company founding";
  if (kind === "company_invest") return "Company invest";
  if (kind === "company_seat_open") return "Company seat";
  if (kind === "company_salary") return "Company salary";
  if (kind === "dev_cheat") return "DEV top-up";
  return kind;
}

function shortDayLabel(dayUtc: string): string {
  const [, month, day] = dayUtc.split("-");
  return `${month}/${day}`;
}

function CashflowChart({ days }: { days: CashflowDay[] }) {
  const maxValue = Math.max(
    1,
    ...days.map((d) => Math.max(d.inflow, d.outflow)),
  );

  return (
    <div
      className={styles.chartPlot}
      role="img"
      aria-label="Cash flow chart"
    >
      <div className={styles.chartBars} aria-hidden="true">
        {days.map((day) => {
          const inPct = day.inflow > 0 ? Math.max(4, (day.inflow / maxValue) * 100) : 0;
          const outPct =
            day.outflow > 0 ? Math.max(4, (day.outflow / maxValue) * 100) : 0;
          return (
            <div key={day.dayUtc} className={styles.dayCol}>
              <div className={styles.dayBars}>
                <span
                  className={`${styles.bar} ${styles.barIn}`}
                  style={{ height: `${inPct}%` }}
                  title={`${day.dayUtc} inflow +${formatMoney(day.inflow)}`}
                />
                <span
                  className={`${styles.bar} ${styles.barOut}`}
                  style={{ height: `${outPct}%` }}
                  title={`${day.dayUtc} outflow −${formatMoney(day.outflow)}`}
                />
              </div>
              <span className={styles.chartTick}>{shortDayLabel(day.dayUtc)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function MoneyBankApp({ onClose }: Props) {
  const [data, setData] = useState<BankSummaryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    const summary = await fetchBank();
    setData(summary);
  }, []);

  async function onDevTopUp() {
    setBusy(true);
    setError(null);
    try {
      const result = await topUpDevBank();
      setData(result.bank);
    } catch (err) {
      setError(err instanceof Error ? err.message : "DEV top-up failed");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    reload()
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load account");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  const cashflowDays = useMemo(
    () => aggregateCashflowByDay(data?.ledger ?? ([] as LedgerEntry[])),
    [data?.ledger],
  );

  const totals = useMemo(() => {
    return cashflowDays.reduce(
      (acc, day) => {
        acc.inflow += day.inflow;
        acc.outflow += day.outflow;
        return acc;
      },
      { inflow: 0, outflow: 0 },
    );
  }, [cashflowDays]);

  const phase = resolveLoadPhase({
    loading,
    error,
    settled: data !== null,
    isEmpty: data !== null && data.ledger.length === 0,
  });
  const chartPhase = resolveLoadPhase({
    loading,
    error,
    settled: data !== null,
    isEmpty: cashflowDays.length === 0,
  });

  return (
    <div className={styles.shell} data-app="moneybank" role="dialog" aria-modal="true">
      <header className={styles.header}>
        <button type="button" className={styles.back} onClick={onClose}>
          ← Home
        </button>
        <div className={styles.brandBlock}>
          <p className={styles.brand}>MoneyBank</p>
          <p className={styles.tagline}>Personal account</p>
        </div>
      </header>

      <main className={styles.main}>
        <section className={styles.balanceCard} aria-label="Account balance">
          <p className={styles.balanceLabel}>Available balance</p>
          {phase === "loading" || phase === "idle" ? (
            <Skeleton lines={2} widths={["48%", "36%"]} />
          ) : (
            <>
              <p className={styles.balance}>
                {data ? formatMoney(data.money) : "—"}
              </p>
              <p className={styles.day}>
                Game day (UTC): {data?.gameDayUtc ?? "…"}
              </p>
            </>
          )}
        </section>

        {error ? <p className={styles.error}>{error}</p> : null}

        {data?.devCheats ? (
          <section className={styles.devPanel} aria-label="Developer cheats">
            <p className={styles.devBadge}>DEV</p>
            <p className={styles.devCopy}>
              Cheats on — wallet floors at{" "}
              {formatMoney(data.devMoneyFloor ?? 0)} when you open MoneyBank.
              Production builds never enable this.
            </p>
            <button
              type="button"
              className={styles.devButton}
              disabled={busy}
              aria-busy={busy}
              onClick={() => void onDevTopUp()}
            >
              <BusyLabel
                busy={busy}
                idle={`Refill to ${formatMoney(data.devMoneyFloor ?? 0)}`}
                pending="Refilling…"
              />
            </button>
          </section>
        ) : null}

        <section className={styles.chartSection} aria-label="Cash flow over time">
          <div className={styles.chartHeader}>
            <h2 className={styles.sectionTitle}>Cash flow</h2>
            <p className={styles.chartHint}>Inflows and outflows by day (UTC)</p>
          </div>

          {chartPhase === "loading" || chartPhase === "idle" ? (
            <Skeleton lines={1} tone="chart" />
          ) : null}

          {chartPhase === "empty" ? (
            <p className={styles.muted}>No movements to chart yet.</p>
          ) : null}

          {chartPhase === "ready" ? (
            <>
              <div className={styles.legend} aria-hidden="true">
                <span className={styles.legendItem}>
                  <span className={`${styles.swatch} ${styles.swatchIn}`} />
                  Inflows
                </span>
                <span className={styles.legendItem}>
                  <span className={`${styles.swatch} ${styles.swatchOut}`} />
                  Outflows
                </span>
              </div>
              <CashflowChart days={cashflowDays} />
              <p className={styles.chartTotals}>
                Shown period: +{formatMoney(totals.inflow)} in · −
                {formatMoney(totals.outflow)} out
              </p>
            </>
          ) : null}
        </section>

        <section className={styles.ledgerSection} aria-label="Transaction history">
          <h2 className={styles.sectionTitle}>Recent activity</h2>
          {phase === "loading" || phase === "idle" ? (
            <LoadingBlock label="Loading statement…" size={18} />
          ) : null}
          {phase === "empty" ? (
            <p className={styles.muted}>No movements yet.</p>
          ) : null}
          {phase === "ready" ? (
            <ul className={styles.ledger}>
              {(data?.ledger ?? []).map((entry) => (
                <li key={entry.id} className={styles.row}>
                  <div className={styles.rowMain}>
                    <span className={styles.kind}>{kindLabel(entry.kind)}</span>
                    <span className={styles.memo}>{entry.memo}</span>
                    <time className={styles.time} dateTime={entry.createdAt}>
                      {new Date(entry.createdAt)
                        .toISOString()
                        .replace("T", " ")
                        .slice(0, 19)}{" "}
                      UTC
                    </time>
                  </div>
                  <div className={styles.rowSide}>
                    <span
                      className={
                        entry.amount >= 0 ? styles.credit : styles.debit
                      }
                    >
                      {entry.amount >= 0 ? "+" : ""}
                      {formatMoney(entry.amount)}
                    </span>
                    <span className={styles.after}>
                      Bal. {formatMoney(entry.balanceAfter)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      </main>
    </div>
  );
}

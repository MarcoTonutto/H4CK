import { useCallback, useEffect, useState } from "react";
import type { BankSummaryResponse } from "@h4ck/shared";
import { fetchBank } from "../api/client";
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
  if (kind === "backup") return "Backup";
  return kind;
}

export function MoneyBankApp({ onClose }: Props) {
  const [data, setData] = useState<BankSummaryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const summary = await fetchBank();
    setData(summary);
  }, []);

  useEffect(() => {
    let cancelled = false;
    reload().catch((err) => {
      if (!cancelled) {
        setError(err instanceof Error ? err.message : "Failed to load account");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [reload]);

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
          <p className={styles.balance}>
            {data ? formatMoney(data.money) : "—"}
          </p>
          <p className={styles.day}>
            Game day (UTC): {data?.gameDayUtc ?? "…"}
          </p>
        </section>

        {error ? <p className={styles.error}>{error}</p> : null}

        <section className={styles.ledgerSection} aria-label="Transaction history">
          <h2 className={styles.sectionTitle}>Recent activity</h2>
          {!data && !error ? (
            <p className={styles.muted}>Loading statement…</p>
          ) : null}
          {data && data.ledger.length === 0 ? (
            <p className={styles.muted}>No movements yet.</p>
          ) : null}
          <ul className={styles.ledger}>
            {(data?.ledger ?? []).map((entry) => (
              <li key={entry.id} className={styles.row}>
                <div className={styles.rowMain}>
                  <span className={styles.kind}>{kindLabel(entry.kind)}</span>
                  <span className={styles.memo}>{entry.memo}</span>
                  <time className={styles.time} dateTime={entry.createdAt}>
                    {new Date(entry.createdAt).toISOString().replace("T", " ").slice(0, 19)}{" "}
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
        </section>
      </main>
    </div>
  );
}

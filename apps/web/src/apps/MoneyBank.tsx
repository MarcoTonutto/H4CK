import { useCallback, useEffect, useMemo, useState } from "react";
import {
  balanceSeriesFromLedger,
  type BankSummaryResponse,
  type LedgerEntry,
} from "@h4ck/shared";
import { fetchBank, topUpDevBank } from "../api/client";
import { CashflowChart } from "../components/CashflowChart";
import { BusyLabel, LoadingBlock, Skeleton } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./MoneyBank.module.css";

interface Props {
  onClose: () => void;
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function formatLedgerTime(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function kindLabel(kind: string): string {
  if (kind === "salary_full") return "Work salary";
  if (kind === "salary_partial") return "Pay after a missed day";
  if (kind === "store_install") return "Store purchase";
  if (kind === "server_purchase") return "ServerHub purchase";
  if (kind === "server_upgrade") return "ServerHub upgrade";
  if (kind === "company_hq_move") return "Company HQ move";
  if (kind === "company_debt") return "Company debt";
  if (kind === "server_upkeep") return "ServerHub upkeep";
  if (kind === "backup") return "Backup";
  if (kind === "scam_loot") return "Scam payout";
  if (kind === "scam_loss") return "Scam loss";
  if (kind === "npc_data_sale") return "Data sold now";
  if (kind === "market_sale") return "Data sold to player";
  if (kind === "market_buy") return "Data bought from player";
  if (kind === "company_found") return "Company founding";
  if (kind === "company_invest") return "Company invest";
  if (kind === "company_seat_open") return "Company seat";
  if (kind === "company_hq_move") return "Company HQ move";
  if (kind === "company_debt") return "Company debt";
  if (kind === "company_salary") return "Company salary";
  if (kind === "ai_agent_buy") return "DataCrawlers purchase";
  if (kind === "ai_agent_run") return "DataCrawlers run";
  if (kind === "ai_agent_upgrade") return "DataCrawlers Data Yield upgrade";
  if (kind === "ai_helper_buy") return "AIHelpers purchase";
  if (kind === "ai_helper_run") return "AIHelpers run";
  if (kind === "ai_helper_upgrade") return "AIHelpers upgrade";
  if (kind === "casyno_bet") return "Casyno bet";
  if (kind === "casyno_win") return "Casyno win";
  if (kind === "casyno_jackpot") return "Casyno jackpot";
  if (kind === "gambero_daily") return "Gambero daily reward (legacy)";
  if (kind === "gambero_onboarding") return "Gambero reward";
  if (kind === "mission_reward") return "Missions reward";
  if (kind === "bitch_continuous_delete") return "B.I.T.C.H. continuous delete";
  if (kind === "bitch_continuous_delete_upgrade")
    return "B.I.T.C.H. continuous delete upgrade";
  if (kind === "bitch_change_all") return "B.I.T.C.H. change all";
  if (kind === "hidden_port") return "Hidden Port";
  if (kind === "sabotage") return "Sabotage";
  if (kind === "block_services") return "Block Services";
  if (kind === "electoral_interference") return "Electoral Interference";
  if (kind === "counter_hack") return "Counter-hack";
  if (kind === "figa_champion") return "F.I.G.A. champion prize";
  if (kind === "stock_buy") return "Stock&Tonic purchase";
  if (kind === "stock_sell") return "Stock&Tonic sale";
  if (kind === "stock_fee") return "Stock&Tonic fee";
  if (kind === "stock_dividend") return "Stock&Tonic dividend";
  if (kind === "stock_delist_refund") return "Stock&Tonic delist refund";
  if (kind === "dev_cheat") return "Developer grant";
  if (kind === "admin_adjust") return "Admin money change";
  if (kind === "mail_send") return "Mail sent";
  if (kind === "mail_receive") return "Mail received";
  if (kind === "virus_camouflage") return "Virus camouflage";
  if (kind === "virus_loot") return "Virus proceeds";
  if (kind === "antivirus_scan") return "Antivirus scan";
  if (kind === "antivirus_remove") return "Antivirus removal";
  if (kind === "balance_change") return "Balance change";
  return kind.replaceAll("_", " ");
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

  async function onDevGrant() {
    setBusy(true);
    setError(null);
    try {
      const result = await topUpDevBank();
      setData(result.bank);
    } catch (err) {
      setError(err instanceof Error ? err.message : "DEV grant failed");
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

  const balancePoints = useMemo(
    () => balanceSeriesFromLedger(data?.ledger ?? ([] as LedgerEntry[])),
    [data?.ledger],
  );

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
    isEmpty: balancePoints.length === 0,
  });

  return (
    <div className={styles.shell} data-app="moneybank" role="dialog" aria-modal="true">
      <header className={styles.header}>
        <button
          type="button"
          className={styles.back}
          onClick={onClose}
          aria-label="Home"
        >
          ← Home
        </button>
        <div className={styles.brandBlock}>
          <p className={styles.brand}>MoneyBank</p>
          <p className={styles.tagline}>See your money and every payment.</p>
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
                {data ? formatMoney(data.money) : "-"}
              </p>
              <p className={styles.day}>Pay day: {data?.gameDayUtc ?? "…"}</p>
            </>
          )}
        </section>

        {error ? <p className={styles.error}>{error}</p> : null}

        {data?.devCheats ? (
          <section className={styles.devPanel} aria-label="Developer cheats">
            <p className={styles.devBadge}>DEV</p>
            <p className={styles.devCopy}>
              Cheats on. Each click adds{" "}
              {formatMoney(data.devMoneyGrant ?? 0)} (no auto top-up).
              Production builds never enable this.
            </p>
            <button
              type="button"
              className={styles.devButton}
              disabled={busy}
              aria-busy={busy}
              onClick={() => void onDevGrant()}
            >
              <BusyLabel
                busy={busy}
                idle={`+${formatMoney(data.devMoneyGrant ?? 0)}`}
                pending="Granting…"
              />
            </button>
          </section>
        ) : null}

        <section className={styles.chartSection} aria-label="Account balance over time">
          <div className={styles.chartHeader}>
            <h2 className={styles.sectionTitle}>Balance over time</h2>
            <p className={styles.chartHint}>
              Balance from your recent movements
            </p>
          </div>

          {chartPhase === "loading" || chartPhase === "idle" ? (
            <Skeleton lines={1} tone="chart" />
          ) : null}

          {chartPhase === "empty" ? (
            <p className={styles.muted}>No movements to chart yet.</p>
          ) : null}

          {chartPhase === "ready" ? (
            <CashflowChart points={balancePoints} />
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
                      {formatLedgerTime(entry.createdAt)}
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

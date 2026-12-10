import { useCallback, useEffect, useState } from "react";
import type { BitchStatusResponse } from "@h4ck/shared";
import {
  fetchBitch,
  runBitchChangeAll,
  setBitchContinuousDelete,
  setBitchScan,
} from "../api/client";
import { BusyLabel, LoadingBlock, Skeleton } from "../components/Loading";
import { PlayerName } from "../components/PlayerName";
import { resolveLoadPhase } from "../lib/loadState";
import { BitchChart } from "./BitchChart";
import { BitchCrawlerViz } from "./BitchCrawlerViz";
import styles from "./Bitch.module.css";

interface Props {
  onClose: () => void;
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function Switch({
  on,
  disabled,
  label,
  onToggle,
}: {
  on: boolean;
  disabled?: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className={styles.toggle}
      data-on={on}
      disabled={disabled}
      aria-pressed={on}
      aria-label={label}
      onClick={onToggle}
    >
      <span className={styles.toggleKnob} />
    </button>
  );
}

export function BitchApp({ onClose }: Props) {
  const [data, setData] = useState<BitchStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const status = await fetchBitch();
    setData(status);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    reload()
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load B.I.T.C.H.",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  useEffect(() => {
    if (!data?.installed) return;
    const t = window.setInterval(() => {
      void reload().catch(() => undefined);
    }, 20_000);
    return () => window.clearInterval(t);
  }, [data?.installed, reload]);

  async function onScanToggle() {
    if (!data || busy) return;
    setBusy("scan");
    setError(null);
    try {
      const next = await setBitchScan(!data.scanEnabled);
      setData(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scan toggle failed");
    } finally {
      setBusy(null);
    }
  }

  async function onDeleteToggle() {
    if (!data || busy) return;
    const turningOn = !data.continuousDeleteEnabled;
    if (
      turningOn &&
      !window.confirm(
        `Turn on continuous delete?\nCharge ${formatMoney(data.constants.continuousDeleteFee)} now, then every 24h while on.\nDeletes ${data.constants.deletePerHourMin} to ${data.constants.deletePerHourMax} foreign copies of your data each hour.`,
      )
    ) {
      return;
    }
    setBusy("delete");
    setError(null);
    try {
      const next = await setBitchContinuousDelete(turningOn);
      setData(next);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Continuous delete toggle failed",
      );
    } finally {
      setBusy(null);
    }
  }

  async function onChangeAll() {
    if (!data || busy) return;
    if (
      !window.confirm(
        `Wipe ALL copies of your data that others hold for ${formatMoney(data.constants.changeAllCost)}?\nThey stay on Disk but cannot be used for Scam or sale.`,
      )
    ) {
      return;
    }
    setBusy("change");
    setError(null);
    try {
      const result = await runBitchChangeAll();
      setData(result.status);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Change-all failed");
    } finally {
      setBusy(null);
    }
  }

  const phase = resolveLoadPhase({
    loading,
    error,
    settled: data !== null,
    isEmpty: false,
  });

  return (
    <div
      className={styles.shell}
      data-app="bitch"
      role="dialog"
      aria-modal="true"
    >
      <div className={styles.chrome}>
        <header className={styles.header}>
          <button
            type="button"
            className={styles.close}
            onClick={onClose}
            aria-label="Close"
            title="Close"
          >
            ×
          </button>
          <div className={styles.brandBlock}>
            <p className={styles.brand}>B.I.T.C.H.</p>
            <p className={styles.tagline}>
              Find who holds your data and remove those copies.
            </p>
          </div>
          <div className={styles.wallet}>
            <span className={styles.walletLabel}>Money</span>
            <span className={styles.walletValue}>
              {data ? formatMoney(data.money) : "-"}
            </span>
          </div>
        </header>

      </div>

      <div className={styles.body}>
        {error ? <p className={styles.error}>{error}</p> : null}

        {phase === "loading" || phase === "idle" ? (
          <>
            <LoadingBlock label="Starting B.I.T.C.H. suite…" size={18} />
            <Skeleton lines={4} tone="row" />
          </>
        ) : null}

        {data && !data.installed ? (
          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>Not installed</h2>
            <p className={styles.panelCopy}>
              Unlock B.I.T.C.H. from Store (
              {formatMoney(data.constants.unlockPrice)}) to find who holds your
              data and remove those copies.
            </p>
          </section>
        ) : null}

        {data?.installed ? (
          <>
            <section className={styles.panel}>
              <h2 className={styles.panelTitle}>Holders right now</h2>
              <div className={styles.counts}>
                <div className={styles.countCard} data-band="people">
                  <span className={styles.countValue}>
                    {data.holders.people}
                  </span>
                  <span className={styles.countLabel}>People</span>
                </div>
                <div className={styles.countCard} data-band="companies">
                  <span className={styles.countValue}>
                    {data.holders.companies}
                  </span>
                  <span className={styles.countLabel}>Companies</span>
                </div>
                <div className={styles.countCard} data-band="nations">
                  <span className={styles.countValue}>
                    {data.holders.nations}
                  </span>
                  <span className={styles.countLabel}>Nations</span>
                </div>
              </div>
              <p className={styles.alphaNote}>
                For now: people only. Companies and nations come later.
              </p>
              <div className={styles.crawlerSlot}>
                <BitchCrawlerViz
                  scanning={data.scanEnabled}
                  deleteMode={data.continuousDeleteEnabled}
                  people={data.holders.people}
                  companies={data.holders.companies}
                  nations={data.holders.nations}
                />
              </div>
            </section>

            <section className={styles.panel}>
              <h2 className={styles.panelTitle}>Who holds your data</h2>
              <p className={styles.panelCopy}>
                People who still have copies of your data on Disk, sorted by
                how much they hold. Listed BigBlackMarket units stay with the
                seller until sold.
              </p>
              <div className={styles.holderTotal}>
                <span className={styles.holderTotalLabel}>Total units</span>
                <span className={styles.holderTotalValue}>
                  {formatMoney(data.holderTotalQty)}
                </span>
              </div>
              {data.holderList.length === 0 ? (
                <p className={styles.holderEmpty} role="status">
                  Nobody else holds your data right now.
                </p>
              ) : (
                <ul className={styles.holderList} aria-live="polite">
                  {data.holderList.map((holder) => (
                    <li
                      key={`${holder.kind}:${holder.id}`}
                      className={styles.holderRow}
                    >
                      <div className={styles.holderText}>
                        <span className={styles.holderName}>
                          {holder.kind === "person" ? (
                            <PlayerName nick={holder.name} />
                          ) : (
                            holder.name
                          )}
                        </span>
                        {holder.listedQty > 0 ? (
                          <span className={styles.holderListed}>
                            {formatMoney(holder.listedQty)} listed for sale
                          </span>
                        ) : null}
                      </div>
                      <span className={styles.holderQty}>
                        {formatMoney(holder.qty)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className={styles.panel}>
              <h2 className={styles.panelTitle}>Holders over time</h2>
              <BitchChart points={data.history} />
            </section>

            <section className={styles.panel}>
              <div className={styles.row}>
                <div className={styles.rowText}>
                  <p className={styles.rowTitle}>Continuous scan</p>
                  <p className={styles.rowHint}>
                    Free after unlock. Warns you when someone new holds your
                    data. Off means no alerts.
                  </p>
                </div>
                <Switch
                  on={data.scanEnabled}
                  disabled={busy !== null || data.policeLocked}
                  label="Toggle continuous scan"
                  onToggle={() => void onScanToggle()}
                />
              </div>
            </section>

            <section className={styles.panel}>
              <div className={styles.row}>
                <div className={styles.rowText}>
                  <p className={styles.rowTitle}>Continuous delete</p>
                  <p className={styles.rowHint}>
                    Keeps deleting other people&apos;s copies of your data over
                    time.
                  </p>
                  <details className={styles.hintDetails}>
                    <summary>Details</summary>
                    <p className={styles.rowHint}>
                      Costs {formatMoney(data.constants.continuousDeleteFee)}{" "}
                      when turned on, then every 24 hours. Removes{" "}
                      {data.constants.deletePerHourMin} to{" "}
                      {data.constants.deletePerHourMax} copies each hour,
                      including backed-up copies.
                    </p>
                  </details>
                </div>
                <Switch
                  on={data.continuousDeleteEnabled}
                  disabled={busy !== null || data.policeLocked}
                  label="Toggle continuous delete"
                  onToggle={() => void onDeleteToggle()}
                />
              </div>
            </section>

            <section className={styles.panel}>
              <h2 className={styles.panelTitle}>Wipe all copies</h2>
              <p className={styles.panelCopy}>
                Remove every copy of your data that other people hold, in one
                shot.
              </p>
              <details className={styles.hintDetails}>
                <summary>Details</summary>
                <p className={styles.panelCopy}>
                  Costs {formatMoney(data.constants.changeAllCost)}. Does not
                  remove data you hold about other people.
                </p>
              </details>
              <div style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className={styles.dangerBtn}
                  disabled={busy !== null || data.policeLocked}
                  onClick={() => void onChangeAll()}
                >
                  <BusyLabel
                    busy={busy === "change"}
                    idle={`Wipe all · ${formatMoney(data.constants.changeAllCost)}`}
                    pending="Wiping…"
                  />
                </button>
              </div>
            </section>
          </>
        ) : null}
      </div>

      <footer className={styles.statusBar}>
        <span className={styles.statusLeft}>
          <span
            className={styles.statusLed}
            data-on={Boolean(data?.installed && data.scanEnabled)}
            aria-hidden="true"
          />
          {data?.installed
            ? data.scanEnabled
              ? "Status: Scanning…"
              : "Status: Idle"
            : "Status: Not installed"}
        </span>
        <span>B.I.T.C.H. Privacy Suite 2010</span>
      </footer>
    </div>
  );
}

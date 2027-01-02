import { useCallback, useEffect, useState } from "react";
import { type BitchStatusResponse } from "@h4ck/shared";
import {
  fetchBitch,
  setBitchContinuousDelete,
  setBitchScan,
  upgradeBitchContinuousDelete,
} from "../api/client";
import { BusyLabel, LoadingBlock, Skeleton } from "../components/Loading";
import { PlayerName } from "../components/PlayerName";
import { resolveLoadPhase } from "../lib/loadState";
import { BitchChart } from "./BitchChart";
import { BitchCrawlerViz } from "./BitchCrawlerViz";
import styles from "./Bitch.module.css";
import { formatMoney } from "../lib/formatMoney";

interface Props {
  onClose: () => void;
}


function formatDurationHours(hours: number): string {
  if (hours < 24) {
    return `${hours} hour${hours === 1 ? "" : "s"}`;
  }
  const days = Math.floor(hours / 24);
  const rem = hours % 24;
  if (rem === 0) {
    return `${days} day${days === 1 ? "" : "s"}`;
  }
  return `${days} day${days === 1 ? "" : "s"} ${rem} hour${rem === 1 ? "" : "s"}`;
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
  const [durationHours, setDurationHours] = useState(24);
  const [confirmStop, setConfirmStop] = useState(false);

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

  useEffect(() => {
    if (!data?.installed) return;
    const min = data.constants.durationMinHours;
    const max = data.constants.durationMaxHours;
    setDurationHours((prev) => Math.min(max, Math.max(min, prev)));
  }, [data?.installed, data?.constants.durationMinHours, data?.constants.durationMaxHours]);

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

  async function onDeleteTurnOn() {
    if (!data || busy || data.continuousDeleteEnabled) return;
    const prepaid = durationHours * data.constants.hourlyFee;
    if (data.money < prepaid) {
      setError(
        `Not enough money. Continuous delete needs ${formatMoney(prepaid)} for ${formatDurationHours(durationHours)}.`,
      );
      return;
    }
    if (
      !window.confirm(
        `Turn on continuous delete for ${formatDurationHours(durationHours)}?\nPrepaid cost ${formatMoney(prepaid)} (no refund if you stop early).\nRemoves ${data.constants.sessionDeletePerHourMin} to ${data.constants.sessionDeletePerHourMax} of your data held by others each hour.`,
      )
    ) {
      return;
    }
    setBusy("delete");
    setError(null);
    try {
      const next = await setBitchContinuousDelete(true, durationHours);
      setData(next);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Continuous delete start failed",
      );
    } finally {
      setBusy(null);
    }
  }

  async function onDeleteStopConfirmed() {
    if (!data || busy) return;
    setBusy("delete");
    setError(null);
    setConfirmStop(false);
    try {
      const next = await setBitchContinuousDelete(false);
      setData(next);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Continuous delete stop failed",
      );
    } finally {
      setBusy(null);
    }
  }

  async function onUpgrade() {
    if (!data || busy || data.constants.nextUpgradeCost == null) return;
    const {
      nextUpgradeCost,
      nextHourlyFee,
      nextDeletePerHourMin,
      nextDeletePerHourMax,
    } = data.constants;
    if (
      !window.confirm(
        `Buy continuous delete upgrade for ${formatMoney(nextUpgradeCost)}?\nHourly rate becomes ${formatMoney(nextHourlyFee ?? 0)}. Removal range becomes ${formatMoney(nextDeletePerHourMin ?? 0)} to ${formatMoney(nextDeletePerHourMax ?? 0)} data each hour.\nIf a session is already running, the new range and rate apply on the next turn on.`,
      )
    ) {
      return;
    }
    setBusy("upgrade");
    setError(null);
    try {
      const next = await upgradeBitchContinuousDelete();
      setData(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upgrade failed");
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

  const prepaidPreview =
    data != null ? durationHours * data.constants.hourlyFee : 0;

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
              <p className={styles.rowTitle}>Continuous delete</p>
              <p className={styles.rowHint}>
                Prepaid run that removes other people&apos;s copies of your
                data over time. Stops when time ends or you turn it off. No
                refund if you stop early.
              </p>
              <details className={styles.hintDetails}>
                <summary>Details</summary>
                <p className={styles.rowHint}>
                  Pay upfront for the hours you pick (hours times hourly rate).
                  Each hour removes{" "}
                  {data.constants.sessionDeletePerHourMin} to{" "}
                  {data.constants.sessionDeletePerHourMax} data, including
                  backed up data. Only your data held by others is removed.
                </p>
              </details>

              {data.continuousDeleteEnabled ? (
                <div className={styles.sessionBox}>
                  <p className={styles.sessionLine}>
                    Running for{" "}
                    {formatDurationHours(
                      data.continuousDeleteDurationHours ?? 0,
                    )}
                    . Prepaid {formatMoney(data.continuousDeletePrepaidCost ?? 0)}.
                  </p>
                  <p className={styles.sessionLine}>
                    Ends{" "}
                    {data.continuousDeleteEndsAt
                      ? new Date(data.continuousDeleteEndsAt).toLocaleString()
                      : "soon"}
                    . Removes {data.constants.sessionDeletePerHourMin} to{" "}
                    {data.constants.sessionDeletePerHourMax} data each hour.
                  </p>
                  <button
                    type="button"
                    className={styles.dangerBtn}
                    disabled={busy !== null || data.policeLocked}
                    onClick={() => setConfirmStop(true)}
                  >
                    <BusyLabel
                      busy={busy === "delete"}
                      idle="Stop without refund"
                      pending="Stopping…"
                    />
                  </button>
                </div>
              ) : (
                <div className={styles.durationBlock}>
                  <label
                    className={styles.durationLabel}
                    htmlFor="bitch-delete-hours"
                  >
                    Duration: {formatDurationHours(durationHours)} · prepaid{" "}
                    {formatMoney(prepaidPreview)}
                  </label>
                  <input
                    id="bitch-delete-hours"
                    className={styles.durationSlider}
                    type="range"
                    min={data.constants.durationMinHours}
                    max={data.constants.durationMaxHours}
                    step={1}
                    value={durationHours}
                    disabled={busy !== null || data.policeLocked}
                    onChange={(e) => setDurationHours(Number(e.target.value))}
                  />
                  <p className={styles.rowHint}>
                    Hourly rate {formatMoney(data.constants.hourlyFee)}. Maximum
                    estimated cost equals the prepaid total above.
                  </p>
                  <button
                    type="button"
                    className={styles.primaryBtn}
                    disabled={busy !== null || data.policeLocked}
                    onClick={() => void onDeleteTurnOn()}
                  >
                    <BusyLabel
                      busy={busy === "delete"}
                      idle={`Turn on · ${formatMoney(prepaidPreview)}`}
                      pending="Starting…"
                    />
                  </button>
                </div>
              )}
            </section>

            <section className={styles.panel}>
              <h2 className={styles.panelTitle}>Delete upgrades</h2>
              <p className={styles.panelCopy}>
                Level {data.deleteUpgradeLevel} of{" "}
                {data.constants.upgradeMaxLevel}. Each upgrade raises the hourly
                rate and removes more data each hour. Upgrades stay on this
                account.
              </p>
              <p className={styles.rowHint}>
                Current range {data.constants.deletePerHourMin} to{" "}
                {data.constants.deletePerHourMax} data per hour. Hourly rate{" "}
                {formatMoney(data.constants.hourlyFee)}.
              </p>
              {data.constants.nextUpgradeCost != null ? (
                <button
                  type="button"
                  className={styles.primaryBtn}
                  disabled={busy !== null || data.policeLocked}
                  onClick={() => void onUpgrade()}
                >
                  <BusyLabel
                    busy={busy === "upgrade"}
                    idle={`Upgrade · ${formatMoney(data.constants.nextUpgradeCost)}`}
                    pending="Upgrading…"
                  />
                </button>
              ) : (
                <p className={styles.rowHint}>No further upgrades available.</p>
              )}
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

      {confirmStop ? (
        <div
          className={styles.modalBackdrop}
          role="presentation"
          onClick={() => setConfirmStop(false)}
        >
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="bitch-stop-title"
            aria-describedby="bitch-stop-desc"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="bitch-stop-title" className={styles.modalTitle}>
              Stop continuous delete?
            </h2>
            <p id="bitch-stop-desc" className={styles.modalCopy}>
              Time already paid is spent. Stopping now ends the run and you will{" "}
              <strong>not be refunded</strong>.
            </p>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={busy !== null}
                onClick={() => setConfirmStop(false)}
              >
                Keep running
              </button>
              <button
                type="button"
                className={styles.dangerBtn}
                disabled={busy !== null}
                onClick={() => void onDeleteStopConfirmed()}
              >
                <BusyLabel
                  busy={busy === "delete"}
                  idle="Stop without refund"
                  pending="Stopping…"
                />
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

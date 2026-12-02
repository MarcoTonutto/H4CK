import { useCallback, useEffect, useState } from "react";
import type { ServerAxisId, ServerHubStatusResponse } from "@h4ck/shared";
import {
  createBackup,
  fetchServerHub,
  upgradeServerAxis,
} from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./ServerHub.module.css";

interface Props {
  onClose: () => void;
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function formatStat(value: number): string {
  if (Number.isInteger(value)) return String(value);
  return value.toFixed(2).replace(/\.?0+$/, "");
}

export function ServerHubApp({ onClose }: Props) {
  const [data, setData] = useState<ServerHubStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"backup" | ServerAxisId | null>(null);

  const reload = useCallback(async () => {
    const status = await fetchServerHub();
    setData(status);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    reload()
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load ServerHub",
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

  async function onUpgrade(axis: ServerAxisId) {
    if (busy) return;
    setBusy(axis);
    setError(null);
    try {
      await upgradeServerAxis(axis);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upgrade failed");
    } finally {
      setBusy(null);
    }
  }

  async function onBackup() {
    if (busy) return;
    setBusy("backup");
    setError(null);
    try {
      await createBackup();
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Backup failed");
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

  const memPct = data
    ? Math.min(
        100,
        Math.round((data.memory.used / Math.max(1, data.memory.cap)) * 100),
      )
    : 0;

  return (
    <div
      className={styles.shell}
      data-app="serverhub"
      role="dialog"
      aria-modal="true"
    >
      <header className={styles.header}>
        <button type="button" className={styles.back} onClick={onClose}>
          ← Home
        </button>
        <div className={styles.brandBlock}>
          <p className={styles.brand}>ServerHub</p>
          <p className={styles.tagline}>Four-axis rack · UTC ops</p>
        </div>
        <div className={styles.wallet}>
          <span className={styles.walletLabel}>Funds</span>
          <span className={styles.walletValue}>
            {data ? formatMoney(data.money) : "—"}
          </span>
        </div>
      </header>

      <main className={styles.main}>
        {phase === "loading" || phase === "idle" ? (
          <LoadingBlock label="Reading rack…" />
        ) : null}

        {phase === "error" && !data ? (
          <p className={styles.error}>{error}</p>
        ) : null}

        {data ? (
          <>
            <div className={styles.rack} aria-label="Server rack">
              <div className={styles.rackRail} aria-hidden="true" />
              <div className={styles.bay}>
                <div className={styles.bayLabel}>BAY-01 · PRIMARY</div>
                <div
                  className={styles.unit}
                  data-online={data.hasServer ? "true" : "false"}
                >
                  <div className={styles.leds} aria-hidden="true">
                    <span
                      className={styles.led}
                      data-on={data.hasServer ? "true" : "false"}
                    />
                    <span
                      className={styles.led}
                      data-on={data.hasServer ? "true" : "false"}
                    />
                    <span
                      className={styles.ledPulse}
                      data-on={data.hasServer ? "true" : "false"}
                    />
                  </div>
                  <div className={styles.unitBody}>
                    <p className={styles.unitTitle}>
                      {data.hasServer ? "NODE ONLINE" : "EMPTY SLOT"}
                    </p>
                    <p className={styles.unitMeta}>
                      {data.hasServer
                        ? `P ${formatStat(data.stats.power)} · V ${formatStat(data.stats.speed)} · Sec ${formatStat(data.stats.security)} · ~${data.approxEasyHackHours}h peer Steal`
                        : `No server · stats 1 · Cap ${data.memory.cap} · ~${data.approxEasyHackHours}h peer Steal`}
                    </p>
                  </div>
                  <div className={styles.vents} aria-hidden="true" />
                </div>

                <div className={styles.unit} data-kind="storage">
                  <div className={styles.leds} aria-hidden="true">
                    <span
                      className={styles.led}
                      data-on={data.backupCount > 0 ? "true" : "false"}
                    />
                    <span className={styles.led} data-on="false" />
                  </div>
                  <div className={styles.unitBody}>
                    <p className={styles.unitTitle}>BACKUP BAY</p>
                    <p className={styles.unitMeta}>
                      {data.lastBackupAt
                        ? `Snapshots: ${data.backupCount} · last ${new Date(data.lastBackupAt).toISOString().slice(0, 19)}Z`
                        : "No snapshot yet"}
                    </p>
                  </div>
                </div>
              </div>
              <div className={styles.rackRail} aria-hidden="true" />
            </div>

            <section className={styles.meter} aria-label="Memory usage">
              <div className={styles.meterHead}>
                <span>Memory</span>
                <span>
                  {data.memory.used} / {data.memory.cap}
                </span>
              </div>
              <div className={styles.barTrack}>
                <div
                  className={styles.barFill}
                  style={{ width: `${memPct}%` }}
                  data-full={data.memory.full ? "true" : "false"}
                />
              </div>
              {data.memory.full ? (
                <p className={styles.warn}>
                  Memory full — Steal data, new Backup, and buy data are blocked.
                </p>
              ) : null}
            </section>

            <section className={styles.axes} aria-label="Server axes">
              <h2 className={styles.axesTitle}>Upgrade tracks</h2>
              <p className={styles.axesLead}>
                Memory first. Power / Speed / Security unlock after the node is
                online.
              </p>
              <ul className={styles.axisList}>
                {data.axes.map((axis) => {
                  const canBuy =
                    axis.nextCostNow != null &&
                    (axis.id === "memory" || data.hasServer);
                  const label =
                    axis.id === "memory" && !data.hasServer
                      ? `Buy first server · ${formatMoney(axis.nextCostNow ?? 0)}`
                      : `Upgrade ${axis.label} · ${formatMoney(axis.nextCostNow ?? 0)}`;
                  return (
                    <li key={axis.id} className={styles.axisCard}>
                      <div className={styles.axisHead}>
                        <span className={styles.axisName}>{axis.label}</span>
                        <span className={styles.axisLevel}>
                          L{axis.level}
                          {axis.id === "memory"
                            ? ` · cap ${formatStat(axis.value)}`
                            : ` · ${formatStat(axis.value)}`}
                        </span>
                      </div>
                      <p className={styles.axisBlurb}>{axis.blurb}</p>
                      <button
                        type="button"
                        className={styles.axisBuy}
                        disabled={!canBuy || busy !== null}
                        aria-busy={busy === axis.id}
                        onClick={() => void onUpgrade(axis.id)}
                      >
                        <BusyLabel
                          busy={busy === axis.id}
                          idle={
                            canBuy
                              ? label
                              : axis.id === "memory"
                                ? "Memory maxed?"
                                : "Needs server online"
                          }
                          pending="Provisioning…"
                        />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>

            {error ? <p className={styles.error}>{error}</p> : null}
            {data.accountantDiscount ? (
              <p className={styles.perk}>
                Accountant: −3% on server upgrades &amp; backup.
              </p>
            ) : null}

            <section className={styles.actions}>
              <button
                type="button"
                className={styles.secondary}
                disabled={busy !== null || Boolean(data.memory.full)}
                aria-busy={busy === "backup"}
                onClick={() => void onBackup()}
              >
                <BusyLabel
                  busy={busy === "backup"}
                  idle={`Backup snapshot · ${formatMoney(data.backupCostNow)}`}
                  pending="Snapshotting…"
                />
              </button>
              <p className={styles.hint}>
                Backup locks in data you hold right now. New data stays at risk
                until you pay again. Heat fail gradient is unchanged; your
                Security only lengthens attackers&apos; jobs.
              </p>
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}

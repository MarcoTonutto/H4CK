import { useCallback, useEffect, useState } from "react";
import type { ServerAxisId, ServerHubStatusResponse } from "@h4ck/shared";
import {
  createBackup,
  fetchServerHub,
  upgradeServerAxis,
} from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import { ServerRackViz } from "./ServerRackViz";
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
        <button
          type="button"
          className={styles.home}
          onClick={onClose}
          aria-label="Home"
          title="Home"
        >
          <svg
            className={styles.homeIcon}
            viewBox="0 0 24 24"
            width="18"
            height="18"
            aria-hidden="true"
            focusable="false"
          >
            <path
              fill="currentColor"
              d="M12 3.2 3.8 10.2c-.3.25-.3.7 0 .95l.7.6c.25.2.6.2.85 0L12 6.9l6.65 4.85c.25.2.6.2.85 0l.7-.6c.3-.25.3-.7 0-.95L12 3.2Z"
            />
            <path
              fill="currentColor"
              d="M6.5 11.2V19c0 .55.45 1 1 1h3.2v-4.2c0-.55.45-1 1-1h.6c.55 0 1 .45 1 1V20H17c.55 0 1-.45 1-1v-7.8l-6-4.4-5.5 4.4Z"
            />
          </svg>
        </button>
        <div className={styles.brandBlock}>
          <p className={styles.brand}>ServerHub</p>
          <p className={styles.tagline}>Disk, CPU, Bandwidth, Firewall</p>
        </div>
        <div className={styles.wallet}>
          <span className={styles.walletLabel}>Funds</span>
          <span className={styles.walletValue}>
            {data ? formatMoney(data.money) : "-"}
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
            <div className={styles.rackWrap} aria-label="Server rack">
              <ServerRackViz
                hasServer={data.hasServer}
                levels={data.levels}
                backupCount={data.backupCount}
              />
              <p className={styles.unitMeta}>
                {data.hasServer
                  ? `CPU ${formatStat(data.stats.power)} · Bandwidth ${formatStat(data.stats.speed)} · Firewall ${formatStat(data.stats.security)} · Steal about ${data.approxEasyHackHours}h on a peer`
                  : `No server yet · Disk ${data.memory.cap} · Steal about ${data.approxEasyHackHours}h on a peer`}
                {data.lastBackupAt
                  ? ` · Snapshots ${data.backupCount}`
                  : ""}
              </p>
            </div>

            <section className={styles.meter} aria-label="Disk usage">
              <div className={styles.meterHead}>
                <span>Disk</span>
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
                  Disk full. Steal, Backup, and buying data are blocked until you free space.
                </p>
              ) : null}
            </section>

            <section className={styles.axes} aria-label="Server axes">
              <h2 className={styles.axesTitle}>Upgrade tracks</h2>
              <p className={styles.axesLead}>
                Disk first. CPU / Bandwidth / Firewall unlock after the node is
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
                          Level {axis.level}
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
                                ? "Disk at max"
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
                Accountant job perk: −3% on server upgrades and Backup.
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
                Backup protects data you hold right now. New data stays at risk
                until you pay again.
              </p>
              <details className={styles.hintDetails}>
                <summary>Details</summary>
                <p className={styles.hint}>
                  Firewall lengthens attackers&apos; jobs against you. It does
                  not change how much risk a failed hack adds.
                </p>
              </details>
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}

import { useCallback, useEffect, useState } from "react";
import {
  lootAxisDisplayValue,
  STEAL_LOOT_MAX_LEVEL,
  type ServerAxisId,
  type ServerHubStatusResponse,
} from "@h4ck/shared";
import {
  createBackup,
  fetchServerHub,
  upgradeServerAxis,
} from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import { ServerAxisViz } from "./ServerAxisViz";
import { ServerPart } from "./BbmInventoryIcons";
import styles from "./ServerHub.module.css";
import { formatMoney } from "../lib/formatMoney";

interface Props {
  onClose: () => void;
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
          <p className={styles.tagline}>
            Grow Disk space, speed up hacks, and back up data.
          </p>
        </div>
        <div className={styles.wallet}>
          <span className={styles.walletLabel}>Money</span>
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
            <p className={styles.unitMeta}>
              {data.hasServer
                ? `CPU ${formatStat(data.stats.power)} · Bandwidth ${formatStat(data.stats.speed)} · Firewall ${formatStat(data.stats.security)} · Steal on a similar player ~${data.approxEasyHackHours}h`
                : `No server yet · Disk ${formatMoney(data.memory.cap)} · Steal on a similar player ~${data.approxEasyHackHours}h`}
              {data.lastBackupAt ? ` · Backups ${data.backupCount}` : ""}
            </p>

            <section className={styles.meter} aria-label="Disk usage">
              <div className={styles.meterHead}>
                <span>Disk</span>
                <span>
                  {formatMoney(data.memory.used)} / {formatMoney(data.memory.cap)}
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
              <h2 className={styles.axesTitle}>Upgrades</h2>
              <p className={styles.axesLead}>
                Buy Disk first. CPU, Bandwidth, Firewall, and Data Yield open
                after your server is online.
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
                            ? ` · Disk ${formatStat(axis.value)}`
                            : axis.id === "loot"
                              ? ` · ${lootAxisDisplayValue(axis.level)} data${
                                  axis.level >= STEAL_LOOT_MAX_LEVEL
                                    ? " · max"
                                    : ""
                                }`
                              : ` · ${formatStat(axis.value)}`}
                        </span>
                      </div>
                      <p className={styles.axisBlurb}>{axis.blurb}</p>
                      {axis.nextComponentName ? (
                        <div className={styles.axisNeed}>
                          {axis.nextComponentKind &&
                          axis.nextComponentLevel ? (
                            <ServerPart
                              kind={axis.nextComponentKind}
                              level={axis.nextComponentLevel}
                              size="detail"
                            />
                          ) : null}
                          <p className={styles.axisBlurb}>
                            Needs one {axis.nextComponentName}. You have{" "}
                            {axis.nextComponentOwned ?? 0}.
                          </p>
                        </div>
                      ) : null}
                      <ServerAxisViz
                        axis={axis.id}
                        level={axis.level}
                        hasServer={data.hasServer}
                      />
                      <button
                        type="button"
                        className={styles.axisBuy}
                        disabled={
                          !canBuy ||
                          busy !== null ||
                          Boolean(
                            axis.nextComponentName &&
                              (axis.nextComponentOwned ?? 0) < 1,
                          )
                        }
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
                                : axis.id === "loot" &&
                                    axis.level >= STEAL_LOOT_MAX_LEVEL
                                  ? "Data Yield at max"
                                  : "Needs server online"
                          }
                          pending="Upgrading…"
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
                  idle={
                    data.backupCostNow === 0
                      ? "Backup · Free"
                      : `Backup · ${formatMoney(data.backupCostNow)}`
                  }
                  pending="Backing up…"
                />
              </button>
              <p className={styles.hint}>
                {data.backupCount === 0
                  ? "Your first Backup is free. It freezes a safety copy of data already on your Disk, like insurance against a police raid. Later Backups cost money. New data stays at risk until you Backup again."
                  : "Backup protects data already on your Disk. New data stays at risk until you pay again."}
              </p>
              <details className={styles.hintDetails}>
                <summary>Details</summary>
                <p className={styles.hint}>
                  Firewall slows attackers. It does not change how fast the
                  police bar fills when hacks fail.
                </p>
              </details>
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}

import { useCallback, useEffect, useState } from "react";
import type { ServerHubStatusResponse } from "@h4ck/shared";
import { buyServer, createBackup, fetchServerHub } from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./ServerHub.module.css";

interface Props {
  onClose: () => void;
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

export function ServerHubApp({ onClose }: Props) {
  const [data, setData] = useState<ServerHubStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<"server" | "backup" | null>(null);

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

  async function onBuyServer() {
    if (busy) return;
    setBusy("server");
    setError(null);
    try {
      await buyServer();
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Purchase failed");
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
    ? Math.min(100, Math.round((data.memory.used / Math.max(1, data.memory.cap)) * 100))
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
          <p className={styles.tagline}>Rack control · UTC ops</p>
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
                        ? `Cap ${data.memory.cap} · ~${data.approxEasyHackHours}h easy hacks`
                        : `No server · Cap ${data.memory.cap} · ~${data.approxEasyHackHours}h placeholder`}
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

            {error ? <p className={styles.error}>{error}</p> : null}
            {data.accountantDiscount ? (
              <p className={styles.perk}>
                Accountant: −3% on server &amp; backup.
              </p>
            ) : null}

            <section className={styles.actions}>
              {!data.hasServer ? (
                <button
                  type="button"
                  className={styles.primary}
                  disabled={busy !== null}
                  aria-busy={busy === "server"}
                  onClick={() => void onBuyServer()}
                >
                  <BusyLabel
                    busy={busy === "server"}
                    idle={`Buy first server · ${formatMoney(data.firstServerCostNow)}`}
                    pending="Provisioning…"
                  />
                </button>
              ) : (
                <p className={styles.onlineNote}>
                  First server online. Cap 1000 · times ≈ ÷3. No further upgrades
                  in MVP.
                </p>
              )}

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
                until you pay again.
              </p>
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}

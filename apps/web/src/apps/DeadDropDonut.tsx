import { useCallback, useEffect, useState } from "react";
import type {
  DeadDropDonutStatusResponse,
  DeadDropDonutUpgradeId,
} from "@h4ck/shared";
import {
  buyDeadDropDonutUpgrade,
  fetchDeadDropDonut,
} from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./DeadDropDonut.module.css";

interface Props {
  onClose: () => void;
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function formatKeep(factor: number): string {
  const kept = Math.round(factor * 100);
  return `${kept}% kept`;
}

function effectLabel(id: DeadDropDonutUpgradeId, factor: number): string {
  if (id === "quick_cool") {
    const days = (7 * factor).toFixed(1);
    return `${days} day cool-down`;
  }
  if (id === "soft_restart") {
    const pct = Math.round(50 * factor);
    return `${pct}% after raid`;
  }
  const cut = Math.round((1 - factor) * 100);
  return cut === 0 ? "No cut yet" : `${cut}% quieter fails`;
}

export function DeadDropDonutApp({ onClose }: Props) {
  const [data, setData] = useState<DeadDropDonutStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const status = await fetchDeadDropDonut();
    setData(status);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    reload()
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load Dead Drop Donut",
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

  async function onBuy(upgradeId: DeadDropDonutUpgradeId) {
    setBusy(upgradeId);
    setError(null);
    try {
      const next = await buyDeadDropDonutUpgrade(upgradeId);
      setData(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Purchase failed");
    } finally {
      setBusy(null);
    }
  }

  const phase = resolveLoadPhase({
    loading,
    error,
    settled: data != null,
    isEmpty: false,
  });
  const trackingPct = Math.round((data?.tracking ?? 0) * 100);

  return (
    <section className={styles.shell} aria-label="Dead Drop Donut">
      <header className={styles.header}>
        <button type="button" className={styles.back} onClick={onClose}>
          Back
        </button>
        <div className={styles.brandBlock}>
          <h1 className={styles.brand}>Dead Drop Donut</h1>
          <p className={styles.tagline}>
            Permanent cover for noisy failed hacks
          </p>
        </div>
      </header>

      <div className={styles.main}>
        {phase === "loading" ? <LoadingBlock label="Loading cover…" /> : null}
        {error ? <p className={styles.error}>{error}</p> : null}

        {data ? (
          <>
            <div className={styles.meter}>
              <p className={styles.meterLabel}>Current Interception</p>
              <p className={styles.meterValue}>{trackingPct}%</p>
              <div
                className={styles.barTrack}
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={trackingPct}
                aria-label="Interception"
              >
                <div
                  className={styles.barFill}
                  style={{ width: `${trackingPct}%` }}
                />
              </div>
            </div>

            <p className={styles.money}>
              Wallet: {formatMoney(data.money)} money
            </p>
            <p className={styles.note}>{data.permanenceNote}</p>

            {!data.installed ? (
              <p className={styles.error}>
                Install Dead Drop Donut from Store to buy upgrades. Owned levels
                still apply.
              </p>
            ) : null}

            <ul className={styles.list}>
              {data.upgrades.map((up) => (
                <li key={up.id} className={styles.card}>
                  <div className={styles.cardHead}>
                    <h2 className={styles.cardTitle}>{up.name}</h2>
                    <span className={styles.levelBadge}>
                      Level {up.level}/{up.maxLevel}
                    </span>
                  </div>
                  <p className={styles.blurb}>{up.blurb}</p>
                  <dl className={styles.effects}>
                    <div className={styles.effect}>
                      <dt>Now</dt>
                      <dd>
                        {effectLabel(up.id, up.keepFactor)}
                        <br />
                        <small>{formatKeep(up.keepFactor)}</small>
                      </dd>
                    </div>
                    <div className={styles.effect}>
                      <dt>Next</dt>
                      <dd>
                        {up.nextKeepFactor == null
                          ? "Maxed"
                          : effectLabel(up.id, up.nextKeepFactor)}
                        {up.nextKeepFactor != null ? (
                          <>
                            <br />
                            <small>{formatKeep(up.nextKeepFactor)}</small>
                          </>
                        ) : null}
                      </dd>
                    </div>
                  </dl>
                  {up.canUpgrade && up.nextCost != null ? (
                    <button
                      type="button"
                      className={styles.buy}
                      disabled={
                        !data.installed ||
                        busy != null ||
                        data.money < up.nextCost
                      }
                      onClick={() => void onBuy(up.id)}
                    >
                      <BusyLabel
                        busy={busy === up.id}
                        idle={`Buy level ${up.level + 1} · ${formatMoney(up.nextCost)}`}
                        pending="Buying…"
                      />
                    </button>
                  ) : (
                    <p className={styles.maxed}>Maximum level reached</p>
                  )}
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </section>
  );
}

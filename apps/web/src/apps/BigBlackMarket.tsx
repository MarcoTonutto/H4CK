import { useCallback, useEffect, useState } from "react";
import type { MarketStatusResponse } from "@h4ck/shared";
import { fetchMarket } from "../api/client";
import { LoadingBlock, Skeleton } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./BigBlackMarket.module.css";

interface Props {
  onClose: () => void;
}

export function BigBlackMarketApp({ onClose }: Props) {
  const [data, setData] = useState<MarketStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    const status = await fetchMarket();
    setData(status);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    reload()
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load market");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  const phase = resolveLoadPhase({
    loading,
    error,
    settled: data !== null,
    isEmpty: data !== null && data.listings.length === 0,
  });

  return (
    <div
      className={styles.shell}
      data-app="bigblackmarket"
      role="dialog"
      aria-modal="true"
    >
      <header className={styles.header}>
        <button type="button" className={styles.back} onClick={onClose}>
          ← Home
        </button>
        <div>
          <p className={styles.brand}>BigBlackMarket</p>
          <p className={styles.tagline}>Peer data exchange</p>
        </div>
      </header>
      <main className={styles.main}>
        {error ? <p className={styles.error}>{error}</p> : null}
        {phase === "loading" || phase === "idle" ? (
          <>
            <LoadingBlock label="Loading market…" size={18} />
            <Skeleton lines={3} tone="row" />
          </>
        ) : null}
        {data ? (
          <>
            <p className={styles.note}>{data.note}</p>
            <p className={styles.meta}>
              Listings: {data.listings.length} · Memory{" "}
              {data.memory.used}/{data.memory.cap}
              {data.memory.full ? " · FULL (buy blocked)" : ""}
            </p>
            {phase === "empty" ? (
              <ul className={styles.list}>
                <li className={styles.empty}>No active listings (stub).</li>
              </ul>
            ) : (
              <ul className={styles.list}>
                {data.listings.map((row) => (
                  <li key={row.id}>
                    {row.sellerNick} · {row.dataQty} data · {row.price}
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : null}
      </main>
    </div>
  );
}

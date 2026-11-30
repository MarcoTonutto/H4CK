import { useCallback, useEffect, useState } from "react";
import type { MarketStatusResponse } from "@h4ck/shared";
import { fetchMarket } from "../api/client";
import styles from "./BigBlackMarket.module.css";

interface Props {
  onClose: () => void;
}

export function BigBlackMarketApp({ onClose }: Props) {
  const [data, setData] = useState<MarketStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const status = await fetchMarket();
    setData(status);
  }, []);

  useEffect(() => {
    let cancelled = false;
    reload().catch((err) => {
      if (!cancelled) {
        setError(err instanceof Error ? err.message : "Failed to load market");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [reload]);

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
        <p className={styles.note}>{data?.note ?? "Loading…"}</p>
        <p className={styles.meta}>
          Listings: {data?.listings.length ?? 0} · Memory{" "}
          {data ? `${data.memory.used}/${data.memory.cap}` : "—"}
          {data?.memory.full ? " · FULL (buy blocked)" : ""}
        </p>
        <ul className={styles.list}>
          {(data?.listings ?? []).length === 0 ? (
            <li className={styles.empty}>No active listings (stub).</li>
          ) : (
            data!.listings.map((row) => (
              <li key={row.id}>
                {row.sellerNick} · {row.dataQty} data · {row.price}
              </li>
            ))
          )}
        </ul>
      </main>
    </div>
  );
}

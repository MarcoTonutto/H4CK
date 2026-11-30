import { useCallback, useEffect, useState } from "react";
import type { StoreStatusResponse } from "@h4ck/shared";
import { fetchStore, installApp } from "../api/client";
import styles from "./Store.module.css";

interface Props {
  onClose: () => void;
  onInstalled?: () => void;
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

export function StoreApp({ onClose, onInstalled }: Props) {
  const [data, setData] = useState<StoreStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const status = await fetchStore();
    setData(status);
  }, []);

  useEffect(() => {
    let cancelled = false;
    reload().catch((err) => {
      if (!cancelled) {
        setError(err instanceof Error ? err.message : "Failed to load Store");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  async function onInstall(appId: string) {
    setBusyId(appId);
    setError(null);
    try {
      await installApp(appId);
      await reload();
      onInstalled?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Install failed");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className={styles.shell} data-app="store" role="dialog" aria-modal="true">
      <header className={styles.header}>
        <button type="button" className={styles.back} onClick={onClose}>
          ← Home
        </button>
        <div className={styles.brandBlock}>
          <p className={styles.brand}>Store</p>
          <p className={styles.tagline}>Official app showcase</p>
        </div>
        <div className={styles.wallet}>
          <span className={styles.walletLabel}>Balance</span>
          <span className={styles.walletValue}>
            {data ? formatMoney(data.money) : "—"}
          </span>
        </div>
      </header>

      <main className={styles.main}>
        <section className={styles.hero} aria-label="Featured">
          <p className={styles.heroEyebrow}>Featured</p>
          <h1 className={styles.heroTitle}>Build your OS</h1>
          <p className={styles.heroCopy}>
            Core tools are free. BigBlackMarket is a late-game sink at{" "}
            {formatMoney(100_000)}.
          </p>
        </section>

        {error ? <p className={styles.error}>{error}</p> : null}
        {data?.accountantDiscount ? (
          <p className={styles.perk}>Accountant active: −3% on paid installs.</p>
        ) : null}

        <section className={styles.shelf} aria-label="App catalog">
          {!data && !error ? (
            <p className={styles.muted}>Loading catalog…</p>
          ) : null}
          {(data?.catalog ?? []).map((item) => {
            const paid = item.listing.price > 0;
            return (
              <article
                key={item.listing.id}
                className={styles.card}
                data-paid={paid ? "true" : "false"}
              >
                <div className={styles.cardGlyph} aria-hidden="true">
                  {item.listing.name.slice(0, 2).toUpperCase()}
                </div>
                <div className={styles.cardBody}>
                  <h2 className={styles.cardName}>{item.listing.name}</h2>
                  <p className={styles.cardBlurb}>{item.listing.blurb}</p>
                  <p className={styles.cardPrice}>
                    {item.listing.free
                      ? "Free"
                      : `${formatMoney(item.priceNow)}${
                          item.priceNow !== item.listing.price
                            ? ` (was ${formatMoney(item.listing.price)})`
                            : ""
                        }`}
                  </p>
                </div>
                <div className={styles.cardAction}>
                  {item.installed ? (
                    <span className={styles.installed}>Installed</span>
                  ) : (
                    <button
                      type="button"
                      className={paid ? styles.buy : styles.get}
                      disabled={busyId === item.listing.id}
                      onClick={() => void onInstall(item.listing.id)}
                    >
                      {busyId === item.listing.id
                        ? "…"
                        : paid
                          ? "Buy"
                          : "Get"}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </section>

        {data ? (
          <p className={styles.memory}>
            Memory {data.memory.used}/{data.memory.cap}
            {data.memory.full ? " — full (Steal / Backup / buy blocked)" : ""}
          </p>
        ) : null}
      </main>
    </div>
  );
}

import { useCallback, useEffect, useState } from "react";
import type { MarketListing, MarketStatusResponse } from "@h4ck/shared";
import {
  buyMarketListing,
  cancelMarketListing,
  createMarketListing,
  fetchMarket,
} from "../api/client";
import { BusyLabel, LoadingBlock, Skeleton } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./BigBlackMarket.module.css";

interface Props {
  onClose: () => void;
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function formatExpiry(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "expired";
  const hours = Math.ceil(ms / (60 * 60 * 1000));
  if (hours < 48) return `${hours}h left`;
  const days = Math.ceil(hours / 24);
  return `${days}d left`;
}

export function BigBlackMarketApp({ onClose }: Props) {
  const [data, setData] = useState<MarketStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [packetId, setPacketId] = useState("");
  const [price, setPrice] = useState("1000");
  const [tab, setTab] = useState<"browse" | "sell">("browse");

  const reload = useCallback(async () => {
    const status = await fetchMarket();
    setData(status);
    setError(null);
    if (!packetId) {
      const first = status.listablePackets.find(
        (p) => !p.listed && p.usableForScamSale,
      );
      if (first) setPacketId(first.id);
    }
  }, [packetId]);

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

  async function onBuy(listing: MarketListing) {
    setBusy(`buy:${listing.id}`);
    setError(null);
    try {
      await buyMarketListing(listing.id);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Buy failed");
    } finally {
      setBusy(null);
    }
  }

  async function onCancel(listing: MarketListing) {
    setBusy(`cancel:${listing.id}`);
    setError(null);
    try {
      await cancelMarketListing(listing.id);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cancel failed");
    } finally {
      setBusy(null);
    }
  }

  async function onList() {
    const parsedPrice = Number(price);
    if (!packetId) {
      setError("Pick a packet to list");
      return;
    }
    if (!Number.isInteger(parsedPrice) || parsedPrice < 0) {
      setError("Price must be a whole number ≥ 0");
      return;
    }
    setBusy("list");
    setError(null);
    try {
      await createMarketListing({ packetId, price: parsedPrice });
      setTab("browse");
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "List failed");
    } finally {
      setBusy(null);
    }
  }

  const phase = resolveLoadPhase({
    loading,
    error: null,
    settled: data !== null,
    isEmpty: data !== null && data.listings.length === 0,
  });

  const listable = (data?.listablePackets ?? []).filter(
    (p) => !p.listed && p.usableForScamSale,
  );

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

        {data && !data.installed ? (
          <section className={styles.panel}>
            <p className={styles.note}>{data.note}</p>
            <p className={styles.meta}>
              Unlock from Store for {formatMoney(100_000)}. Late-game sink on
              purpose.
            </p>
          </section>
        ) : null}

        {data?.installed ? (
          <>
            <p className={styles.note}>{data.note}</p>
            <p className={styles.meta}>
              Wallet {formatMoney(data.money)} · Memory {data.memory.used}/
              {data.memory.cap}
              {data.memory.full ? " · FULL (buy blocked)" : ""} · Listings{" "}
              {data.listings.length} · TTL {data.listingTtlDays}d
            </p>

            <div className={styles.tabs} role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "browse"}
                className={styles.tab}
                data-active={tab === "browse"}
                onClick={() => setTab("browse")}
              >
                Browse
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "sell"}
                className={styles.tab}
                data-active={tab === "sell"}
                onClick={() => setTab("sell")}
              >
                Sell
              </button>
            </div>

            {tab === "browse" ? (
              <section className={styles.panel}>
                <h2 className={styles.panelTitle}>Active listings</h2>
                {phase === "empty" ? (
                  <p className={styles.empty}>
                    No active listings. List a packet from the Sell tab.
                  </p>
                ) : (
                  <ul className={styles.list}>
                    {data.listings.map((row) => (
                      <li key={row.id} className={styles.row}>
                        <div className={styles.rowInfo}>
                          <p className={styles.rowTitle}>
                            {row.subjectLabel} · ×{row.dataQty}
                          </p>
                          <p className={styles.rowMeta}>
                            {row.sellerNick}
                            {row.mine ? " (you)" : ""} ·{" "}
                            {formatMoney(row.price)} ·{" "}
                            {formatExpiry(row.expiresAt)}
                          </p>
                        </div>
                        {row.mine ? (
                          <button
                            type="button"
                            className={styles.secondary}
                            disabled={busy !== null}
                            aria-busy={busy === `cancel:${row.id}`}
                            onClick={() => void onCancel(row)}
                          >
                            <BusyLabel
                              busy={busy === `cancel:${row.id}`}
                              idle="Cancel"
                              pending="…"
                            />
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={styles.primary}
                            disabled={
                              busy !== null ||
                              data.memory.full ||
                              data.money < row.price
                            }
                            aria-busy={busy === `buy:${row.id}`}
                            onClick={() => void onBuy(row)}
                          >
                            <BusyLabel
                              busy={busy === `buy:${row.id}`}
                              idle={`Buy · ${formatMoney(row.price)}`}
                              pending="Buying…"
                            />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ) : (
              <section className={styles.panel}>
                <h2 className={styles.panelTitle}>List a packet</h2>
                <p className={styles.hint}>
                  Data stays in your memory until someone buys. Announcements
                  expire after {data.listingTtlDays} days. Free price.
                </p>
                {listable.length === 0 ? (
                  <p className={styles.empty}>
                    No listable packets. Steal data in H4CK first (and cancel
                    any active listing).
                  </p>
                ) : (
                  <>
                    <label className={styles.label}>
                      Packet
                      <select
                        className={styles.select}
                        value={packetId}
                        onChange={(e) => setPacketId(e.target.value)}
                      >
                        {listable.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.subjectLabel} · ×{p.qty} · {p.subjectKind}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className={styles.label}>
                      Price
                      <input
                        className={styles.input}
                        type="number"
                        min={0}
                        step={1}
                        value={price}
                        onChange={(e) => setPrice(e.target.value)}
                      />
                    </label>
                    <button
                      type="button"
                      className={styles.primary}
                      disabled={busy !== null}
                      aria-busy={busy === "list"}
                      onClick={() => void onList()}
                    >
                      <BusyLabel
                        busy={busy === "list"}
                        idle="Publish listing"
                        pending="Publishing…"
                      />
                    </button>
                  </>
                )}
              </section>
            )}
          </>
        ) : null}
      </main>
    </div>
  );
}

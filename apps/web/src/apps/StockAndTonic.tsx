import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  StockAndTonicStatusResponse,
  StockListingDetailResponse,
} from "@h4ck/shared";
import {
  buyStockShares,
  fetchStockAndTonic,
  fetchStockListing,
  sellStockShares,
} from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./StockAndTonic.module.css";

interface Props {
  onClose: () => void;
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function MiniChart({
  points,
  stroke,
}: {
  points: Array<{ price?: number; perShare?: number }>;
  stroke: string;
}) {
  const values = points
    .map((p) => p.price ?? p.perShare ?? 0)
    .filter((v) => Number.isFinite(v));
  if (values.length < 2) {
    return <p className={styles.chartLabel}>Not enough history yet.</p>;
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1, max - min);
  const w = 320;
  const h = 140;
  const path = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * (w - 8) + 4;
      const y = h - 8 - ((v - min) / span) * (h - 16);
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg className={styles.chart} viewBox={`0 0 ${w} ${h}`} aria-hidden>
      <path d={path} fill="none" stroke={stroke} strokeWidth="2.5" />
    </svg>
  );
}

export function StockAndTonicApp({ onClose }: Props) {
  const [data, setData] = useState<StockAndTonicStatusResponse | null>(null);
  const [detail, setDetail] = useState<StockListingDetailResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [qty, setQty] = useState("10");

  const reload = useCallback(async () => {
    const status = await fetchStockAndTonic();
    setData(status);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    reload()
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  async function openListing(id: string) {
    setBusy(true);
    setError(null);
    try {
      const d = await fetchStockListing(id);
      setDetail(d);
      setQty("10");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open listing");
    } finally {
      setBusy(false);
    }
  }

  async function onBuy() {
    if (!detail || busy) return;
    const n = Number(qty);
    if (!Number.isInteger(n) || n < 1) {
      setError("Enter a whole number of shares");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await buyStockShares({ listingId: detail.listing.id, qty: n });
      await openListing(detail.listing.id);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Buy failed");
    } finally {
      setBusy(false);
    }
  }

  async function onSell() {
    if (!detail || busy) return;
    const n = Number(qty);
    if (!Number.isInteger(n) || n < 1) {
      setError("Enter a whole number of shares");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await sellStockShares({ listingId: detail.listing.id, qty: n });
      await openListing(detail.listing.id);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sell failed");
    } finally {
      setBusy(false);
    }
  }

  const phase = resolveLoadPhase({
    loading,
    error,
    settled: data != null,
    isEmpty: Boolean(data?.installed && data.listings.length === 0),
  });
  const feePct = useMemo(
    () => ((data?.feeRate ?? 0.02) * 100).toFixed(0),
    [data?.feeRate],
  );

  return (
    <div
      className={styles.shell}
      data-app="stockandtonic"
      role="dialog"
      aria-modal="true"
    >
      <header className={styles.header}>
        <button
          type="button"
          className={styles.back}
          onClick={() => {
            if (detail) {
              setDetail(null);
              return;
            }
            onClose();
          }}
        >
          {detail ? "Listings" : "Home"}
        </button>
        <div>
          <h1 className={styles.title}>Stock&Tonic</h1>
          <p className={styles.sub}>
            {detail
              ? detail.listing.companyName
              : "Player company shares · limited bank"}
          </p>
        </div>
      </header>

      <div className={styles.body}>
        {phase === "loading" ? <LoadingBlock label="Loading market…" /> : null}
        {error ? <div className={styles.error}>{error}</div> : null}

        {data && !detail ? (
          <>
            <div className={styles.money}>
              Wallet {formatMoney(data.money)} · fee {feePct}% each side
            </div>
            {!data.installed ? (
              <p className={styles.empty}>
                Install Stock&Tonic from the Store to trade.
              </p>
            ) : data.listings.length === 0 ? (
              <p className={styles.empty}>
                No listed companies yet. World companies list automatically;
                founders go public from Entrepeniour.
              </p>
            ) : (
              <div className={styles.list}>
                {data.listings.map((listing) => (
                  <button
                    key={listing.id}
                    type="button"
                    className={styles.row}
                    onClick={() => void openListing(listing.id)}
                    disabled={busy}
                  >
                    <div>
                      <div className={styles.name}>{listing.companyName}</div>
                      <div className={styles.meta}>
                        Bank {listing.bankInventory.toLocaleString("en-US")} ·
                        reserve {formatMoney(listing.buybackReserve)} · fair{" "}
                        {formatMoney(listing.fairValue)}
                      </div>
                    </div>
                    <div className={styles.price}>
                      {formatMoney(listing.price)}
                    </div>
                  </button>
                ))}
              </div>
            )}

            {data.holdings.length > 0 ? (
              <div className={styles.panel}>
                <p className={styles.chartLabel}>Your holdings</p>
                {data.holdings.map((h) => (
                  <div key={h.listingId} className={styles.meta}>
                    {h.companyName}: {formatMoney(h.shares)} shares · mkt{" "}
                    {formatMoney(h.marketValue)}
                  </div>
                ))}
              </div>
            ) : null}

            {data.archive.length > 0 ? (
              <div className={styles.panel}>
                <p className={styles.chartLabel}>Archive (delisted)</p>
                <div className={styles.list}>
                  {data.archive.map((listing) => (
                    <button
                      key={listing.id}
                      type="button"
                      className={styles.row}
                      onClick={() => void openListing(listing.id)}
                      disabled={busy}
                    >
                      <div>
                        <div className={styles.name}>{listing.companyName}</div>
                        <div className={styles.meta}>
                          Left the market
                          {listing.delistedGameDay
                            ? ` · ${listing.delistedGameDay}`
                            : ""}
                        </div>
                      </div>
                      <div className={styles.price}>
                        {formatMoney(listing.price)}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </>
        ) : null}

        {detail ? (
          <>
            <div className={styles.panel}>
              <div className={styles.price}>
                Price {formatMoney(detail.listing.price)}
              </div>
              <div className={styles.meta}>
                Fair {formatMoney(detail.listing.fairValue)} · bank{" "}
                {detail.listing.bankInventory.toLocaleString("en-US")} · reserve{" "}
                {formatMoney(detail.listing.buybackReserve)} · you own{" "}
                {formatMoney(detail.holdingsMine)}
              </div>
              <p className={styles.chartLabel}>Price history</p>
              <MiniChart points={detail.priceHistory} stroke="#7dcea0" />
              <p className={styles.chartLabel}>Dividend history</p>
              <MiniChart
                points={detail.dividendHistory.map((d) => ({
                  perShare: d.perShare,
                }))}
                stroke="#f0c674"
              />
            </div>

            <div className={styles.panel}>
              <div className={styles.tradeRow}>
                <input
                  className={styles.input}
                  inputMode="numeric"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  aria-label="Share quantity"
                />
                <button
                  type="button"
                  className={styles.btn}
                  disabled={busy || !detail.canBuy}
                  onClick={() => void onBuy()}
                >
                  <BusyLabel busy={busy} idle="Buy" pending="…" />
                </button>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnSecondary}`}
                  disabled={busy || !detail.canSell}
                  onClick={() => void onSell()}
                >
                  Sell
                </button>
              </div>
              {detail.buyBlockedReason ? (
                <p className={styles.hint}>{detail.buyBlockedReason}</p>
              ) : null}
              {detail.sellBlockedReason ? (
                <p className={styles.hint}>{detail.sellBlockedReason}</p>
              ) : null}
              {detail.listing.status === "delisted" ? (
                <p className={styles.hint}>
                  This title left the market. Charts stay available in the
                  archive.
                </p>
              ) : null}
              <p className={styles.hint}>
                Dividend {formatMoney(detail.listing.dividendPerShare)} / share ·{" "}
                {detail.listing.dividendFrequency}
              </p>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}

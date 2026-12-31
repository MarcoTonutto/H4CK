import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  StockAndTonicStatusResponse,
  StockChartRange,
  StockListingDetailResponse,
  StockListingView,
  StockPricePoint,
} from "@h4ck/shared";
import {
  STOCK_CHART_RANGES,
  stockChartRangeDays,
  stockDailyTradeLimitMessage,
} from "@h4ck/shared";
import {
  buyStockShares,
  fetchStockAndTonic,
  fetchStockListing,
  sellStockShares,
} from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import {
  formatMoney as formatGroupedMoney,
  parseGroupedInteger,
} from "../lib/formatMoney";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./StockAndTonic.module.css";

interface Props {
  onClose: () => void;
}

type TabId = "market" | "portfolio" | "archive";

function formatMoney(value: number): string {
  return formatGroupedMoney(Math.round(value));
}

function formatPct(value: number, digits = 2): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(digits)}%`;
}

function formatSignedMoney(value: number): string {
  const sign = value > 0 ? "+" : value < 0 ? "-" : "";
  return `${sign}${formatMoney(Math.abs(value))}`;
}

/** Why Buy is off for this quantity, from the limits the server sent. */
function buyBlockHint(
  detail: StockListingDetailResponse,
  qty: number,
): string | null {
  if (!detail.canBuy) return detail.buyBlockedReason ?? "Cannot buy.";
  if (!Number.isInteger(qty) || qty <= detail.maxBuyQty) return null;
  if (qty > detail.sharesRemainingToday) {
    return stockDailyTradeLimitMessage(detail.sharesRemainingToday);
  }
  if (qty > detail.listing.bankInventory) {
    return detail.listing.bankInventory <= 0
      ? "Bank inventory is empty. Sell shares to the bank to restock."
      : `Bank only has ${formatMoney(detail.listing.bankInventory)} shares.`;
  }
  return stockDailyTradeLimitMessage(detail.sharesRemainingToday);
}

/** Why Sell is off for this quantity, from the limits the server sent. */
function sellBlockHint(
  detail: StockListingDetailResponse,
  qty: number,
): string | null {
  if (!detail.canSell) return detail.sellBlockedReason ?? "Cannot sell.";
  if (!Number.isInteger(qty) || qty <= detail.maxSellQty) return null;
  if (qty > detail.sharesRemainingToday) {
    return stockDailyTradeLimitMessage(detail.sharesRemainingToday);
  }
  if (qty > detail.cashCoveredShares) {
    return `Company cash covers only ${formatMoney(detail.cashCoveredShares)} shares at this price.`;
  }
  if (qty > detail.holdingsMine) {
    return `You own only ${formatMoney(detail.holdingsMine)} shares.`;
  }
  return stockDailyTradeLimitMessage(detail.sharesRemainingToday);
}

function changeTone(value: number): "up" | "down" | "flat" {
  if (value > 0) return "up";
  if (value < 0) return "down";
  return "flat";
}

function TrendArrow({ tone }: { tone: "up" | "down" | "flat" }) {
  if (tone === "flat") {
    return (
      <span className={styles.trendFlat} aria-hidden>
        →
      </span>
    );
  }
  return (
    <span
      className={tone === "up" ? styles.trendUp : styles.trendDown}
      aria-hidden
    >
      {tone === "up" ? "▲" : "▼"}
    </span>
  );
}

function Sparkline({
  values,
  tone,
}: {
  values: number[];
  tone: "up" | "down" | "flat";
}) {
  if (values.length < 2) {
    return <div className={styles.sparkEmpty} aria-hidden />;
  }
  const w = 72;
  const h = 28;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1, max - min);
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * (w - 2) + 1;
      const y = h - 2 - ((v - min) / span) * (h - 4);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
  const stroke =
    tone === "up" ? "#1fa971" : tone === "down" ? "#e24b4b" : "#8a93a3";
  return (
    <svg
      className={styles.spark}
      viewBox={`0 0 ${w} ${h}`}
      width={w}
      height={h}
      aria-hidden
    >
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="1.75"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={pts}
      />
    </svg>
  );
}

function filterHistoryByRange(
  points: StockPricePoint[],
  range: StockChartRange,
  gameDayUtc: string,
): StockPricePoint[] {
  const days = stockChartRangeDays(range);
  if (days == null || points.length === 0) return points;
  const cutoff = (() => {
    const [ys, ms, ds] = gameDayUtc.split("-").map(Number);
    const dt = new Date(Date.UTC(ys!, ms! - 1, ds!));
    dt.setUTCDate(dt.getUTCDate() - (days - 1));
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
    const d = String(dt.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  })();
  const filtered = points.filter((p) => {
    const day = p.gameDayUtc ?? p.at.slice(0, 10);
    return day >= cutoff;
  });
  return filtered.length >= 1 ? filtered : points.slice(-1);
}

function availableRanges(
  points: StockPricePoint[],
  gameDayUtc: string,
): StockChartRange[] {
  if (points.length === 0) return ["ALL"];
  const firstDay = points[0]!.gameDayUtc ?? points[0]!.at.slice(0, 10);
  const [y1, m1, d1] = firstDay.split("-").map(Number);
  const [y2, m2, d2] = gameDayUtc.split("-").map(Number);
  const spanDays = Math.max(
    0,
    Math.round(
      (Date.UTC(y2!, m2! - 1, d2!) - Date.UTC(y1!, m1! - 1, d1!)) / 86_400_000,
    ),
  );
  return STOCK_CHART_RANGES.filter((range) => {
    const need = stockChartRangeDays(range);
    if (need == null) return true;
    if (need === 1) return points.length >= 1;
    return spanDays + 1 >= Math.min(need, 2) || points.length >= 2;
  });
}

function PriceChart({
  points,
  tone,
}: {
  points: StockPricePoint[];
  tone: "up" | "down" | "flat";
}) {
  if (points.length < 2) {
    return (
      <p className={styles.chartHint}>
        Not enough price history for a chart yet.
      </p>
    );
  }
  const values = points.map((p) => p.price);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1, max - min);
  const w = 360;
  const h = 180;
  const padX = 8;
  const padY = 12;
  const coords = values.map((v, i) => {
    const x = padX + (i / (values.length - 1)) * (w - padX * 2);
    const y = h - padY - ((v - min) / span) * (h - padY * 2);
    return { x, y };
  });
  const line = coords
    .map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(" ");
  const area = `${line} L${coords[coords.length - 1]!.x.toFixed(1)},${h - padY} L${coords[0]!.x.toFixed(1)},${h - padY} Z`;
  const stroke =
    tone === "up" ? "#1fa971" : tone === "down" ? "#e24b4b" : "#8a93a3";
  const fill =
    tone === "up"
      ? "rgba(31, 169, 113, 0.16)"
      : tone === "down"
        ? "rgba(226, 75, 75, 0.14)"
        : "rgba(138, 147, 163, 0.12)";

  return (
    <div className={styles.chartWrap}>
      <svg
        className={styles.chartSvg}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label="Price history chart"
      >
        <path d={area} fill={fill} />
        <path
          d={line}
          fill="none"
          stroke={stroke}
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
      <div className={styles.chartScale}>
        <span>{formatMoney(max)}</span>
        <span>{formatMoney(min)}</span>
      </div>
    </div>
  );
}

function ListingRow({
  listing,
  onOpen,
  busy,
}: {
  listing: StockListingView;
  onOpen: (id: string) => void;
  busy: boolean;
}) {
  const tone = changeTone(listing.change);
  return (
    <button
      type="button"
      className={styles.row}
      onClick={() => onOpen(listing.id)}
      disabled={busy}
    >
      <div className={styles.rowMain}>
        <div className={styles.rowTitle}>{listing.companyName}</div>
        <div className={styles.rowSub}>
          {listing.listingKind === "npc" ? "World" : "Player"}
          {listing.sectorId ? ` · ${listing.sectorId.replaceAll("_", " ")}` : ""}
        </div>
      </div>
      <Sparkline values={listing.sparkline} tone={tone} />
      <div className={styles.rowQuote}>
        <div className={styles.rowPrice}>{formatMoney(listing.price)}</div>
        <div
          className={
            tone === "up"
              ? styles.pctUp
              : tone === "down"
                ? styles.pctDown
                : styles.pctFlat
          }
        >
          <TrendArrow tone={tone} /> {formatPct(listing.changePct)}
        </div>
      </div>
    </button>
  );
}

export function StockAndTonicApp({ onClose }: Props) {
  const [data, setData] = useState<StockAndTonicStatusResponse | null>(null);
  const [detail, setDetail] = useState<StockListingDetailResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [qty, setQty] = useState("10");
  const [tab, setTab] = useState<TabId>("market");
  const [range, setRange] = useState<StockChartRange>("ALL");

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
      const ranges = availableRanges(d.priceHistory, d.gameDayUtc);
      setRange(ranges.includes("1W") ? "1W" : ranges[ranges.length - 1]!);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open listing");
    } finally {
      setBusy(false);
    }
  }

  async function onBuy() {
    if (!detail || busy) return;
    const n = parseGroupedInteger(qty);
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
    const n = parseGroupedInteger(qty);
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
      // Company cash may have changed since the screen loaded.
      await fetchStockListing(detail.listing.id)
        .then(setDetail)
        .catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  const buyHint = detail ? buyBlockHint(detail, parseGroupedInteger(qty)) : null;
  const sellHint = detail ? sellBlockHint(detail, parseGroupedInteger(qty)) : null;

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

  const chartPoints = useMemo(() => {
    if (!detail) return [];
    return filterHistoryByRange(detail.priceHistory, range, detail.gameDayUtc);
  }, [detail, range]);

  const chartTone = useMemo(() => {
    if (chartPoints.length < 2) {
      return detail ? changeTone(detail.listing.change) : "flat";
    }
    const first = chartPoints[0]!.price;
    const last = chartPoints[chartPoints.length - 1]!.price;
    return changeTone(last - first);
  }, [chartPoints, detail]);

  const ranges = detail
    ? availableRanges(detail.priceHistory, detail.gameDayUtc)
    : [];

  const portfolioTone = changeTone(data?.portfolio.totalPnl ?? 0);
  const listingTone = detail ? changeTone(detail.listing.change) : "flat";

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
          {detail ? "Back" : "Home"}
        </button>
        <div className={styles.brandBlock}>
          <h1 className={styles.title}>
            {detail ? detail.listing.companyName : "Stock&Tonic"}
          </h1>
          <p className={styles.sub}>
            {detail
              ? detail.company.listingKind === "npc"
                ? "World company"
                : "Player company"
              : "Live market · bank inventory"}
          </p>
        </div>
      </header>

      <div className={styles.body}>
        {phase === "loading" ? <LoadingBlock label="Loading market…" /> : null}
        {error ? <div className={styles.error}>{error}</div> : null}

        {data && !detail ? (
          <>
            <section className={styles.summary} aria-label="Portfolio summary">
              <div className={styles.summaryTop}>
                <div>
                  <p className={styles.summaryLabel}>Portfolio value</p>
                  <p className={styles.summaryValue}>
                    {formatMoney(data.portfolio.totalMarketValue)}
                  </p>
                </div>
                <div className={styles.summaryRight}>
                  <p className={styles.summaryLabel}>Profit and loss</p>
                  <p
                    className={
                      portfolioTone === "up"
                        ? styles.pctUp
                        : portfolioTone === "down"
                          ? styles.pctDown
                          : styles.pctFlat
                    }
                  >
                    <TrendArrow tone={portfolioTone} />{" "}
                    {formatSignedMoney(data.portfolio.totalPnl)}
                    {data.portfolio.totalPnlPct != null
                      ? ` (${formatPct(data.portfolio.totalPnlPct)})`
                      : ""}
                  </p>
                </div>
              </div>
              <p className={styles.walletLine}>
                Wallet {formatMoney(data.money)} · fee {feePct}% each side ·{" "}
                {data.portfolio.positionCount} position
                {data.portfolio.positionCount === 1 ? "" : "s"}
              </p>
            </section>

            {!data.installed ? (
              <p className={styles.empty}>
                Install Stock&Tonic from the Store to trade.
              </p>
            ) : (
              <>
                <nav className={styles.tabs} aria-label="Market sections">
                  {(
                    [
                      ["market", "Market"],
                      ["portfolio", "Portfolio"],
                      ["archive", "Archive"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={
                        tab === id ? styles.tabActive : styles.tab
                      }
                      onClick={() => setTab(id)}
                    >
                      {label}
                    </button>
                  ))}
                </nav>

                {tab === "market" ? (
                  data.listings.length === 0 ? (
                    <p className={styles.empty}>
                      No listed companies yet. Founders go public from
                      Entrepeniour.
                    </p>
                  ) : (
                    <div className={styles.list}>
                      {data.listings.map((listing) => (
                        <ListingRow
                          key={listing.id}
                          listing={listing}
                          onOpen={(id) => void openListing(id)}
                          busy={busy}
                        />
                      ))}
                    </div>
                  )
                ) : null}

                {tab === "portfolio" ? (
                  data.holdings.length === 0 ? (
                    <p className={styles.empty}>
                      No holdings yet. Buy shares from the market list.
                    </p>
                  ) : (
                    <div className={styles.list}>
                      {data.holdings.map((h) => {
                        const tone = changeTone(h.pnl);
                        return (
                          <button
                            key={h.listingId}
                            type="button"
                            className={styles.row}
                            onClick={() => void openListing(h.listingId)}
                            disabled={busy}
                          >
                            <div className={styles.rowMain}>
                              <div className={styles.rowTitle}>
                                {h.companyName}
                              </div>
                              <div className={styles.rowSub}>
                                {formatMoney(h.shares)} shares · avg{" "}
                                {formatMoney(h.avgCost)}
                              </div>
                            </div>
                            <div className={styles.rowQuote}>
                              <div className={styles.rowPrice}>
                                {formatMoney(h.marketValue)}
                              </div>
                              <div
                                className={
                                  tone === "up"
                                    ? styles.pctUp
                                    : tone === "down"
                                      ? styles.pctDown
                                      : styles.pctFlat
                                }
                              >
                                <TrendArrow tone={tone} />{" "}
                                {formatSignedMoney(h.pnl)}
                                {h.pnlPct != null
                                  ? ` (${formatPct(h.pnlPct)})`
                                  : ""}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )
                ) : null}

                {tab === "archive" ? (
                  data.archive.length === 0 ? (
                    <p className={styles.empty}>
                      No delisted titles in the archive yet.
                    </p>
                  ) : (
                    <div className={styles.list}>
                      {data.archive.map((listing) => (
                        <ListingRow
                          key={listing.id}
                          listing={listing}
                          onOpen={(id) => void openListing(id)}
                          busy={busy}
                        />
                      ))}
                    </div>
                  )
                ) : null}
              </>
            )}
          </>
        ) : null}

        {detail ? (
          <>
            <section className={styles.quoteHead}>
              <div className={styles.quotePrice}>
                {formatMoney(detail.listing.price)}
              </div>
              <div
                className={
                  listingTone === "up"
                    ? styles.pctUp
                    : listingTone === "down"
                      ? styles.pctDown
                      : styles.pctFlat
                }
              >
                <TrendArrow tone={listingTone} />{" "}
                {formatSignedMoney(detail.listing.change)} (
                {formatPct(detail.listing.changePct)}) today
              </div>
              <p className={styles.quoteMeta}>
                Fair {formatMoney(detail.listing.fairValue)} · bank{" "}
                {formatMoney(detail.listing.bankInventory)} · you own{" "}
                {formatMoney(detail.holdingsMine)}
              </p>
            </section>

            <section className={styles.chartPanel}>
              <div className={styles.rangeRow} role="tablist" aria-label="Chart range">
                {ranges.map((r) => (
                  <button
                    key={r}
                    type="button"
                    role="tab"
                    aria-selected={range === r}
                    className={
                      range === r ? styles.rangeActive : styles.rangeBtn
                    }
                    onClick={() => setRange(r)}
                  >
                    {r}
                  </button>
                ))}
              </div>
              <PriceChart points={chartPoints} tone={chartTone} />
            </section>

            <section className={styles.statsGrid} aria-label="Key statistics">
              <div className={styles.stat}>
                <span className={styles.statLabel}>Sector</span>
                <span className={styles.statValue}>
                  {detail.company.sectorName ??
                    (detail.company.sectorId
                      ? detail.company.sectorId.replaceAll("_", " ")
                      : "Not set")}
                </span>
              </div>
              <div className={styles.stat}>
                <span className={styles.statLabel}>Nation</span>
                <span className={styles.statValue}>
                  {detail.company.nationName ?? "Not seated"}
                </span>
              </div>
              <div className={styles.stat}>
                <span className={styles.statLabel}>Founder</span>
                <span className={styles.statValue}>
                  {detail.company.founderNick ??
                    (detail.company.listingKind === "npc"
                      ? "World company"
                      : "Unknown")}
                </span>
              </div>
              <div className={styles.stat}>
                <span className={styles.statLabel}>Float</span>
                <span className={styles.statValue}>
                  {formatMoney(detail.company.floatShares)}
                </span>
              </div>
              <div className={styles.stat}>
                <span className={styles.statLabel}>Bank liquidity</span>
                <span className={styles.statValue}>
                  {formatMoney(detail.company.bankLiquidity)}
                </span>
              </div>
              <div className={styles.stat}>
                <span className={styles.statLabel}>Free cash</span>
                <span className={styles.statValue}>
                  {formatMoney(detail.company.freeCash)}
                </span>
              </div>
              <div className={styles.stat}>
                <span className={styles.statLabel}>Cash covers</span>
                <span className={styles.statValue}>
                  {formatMoney(detail.cashCoveredShares)} shares
                </span>
              </div>
              <div className={styles.stat}>
                <span className={styles.statLabel}>Shares left today</span>
                <span className={styles.statValue}>
                  {formatMoney(detail.sharesRemainingToday)}
                </span>
              </div>
              <div className={styles.stat}>
                <span className={styles.statLabel}>Daily net (EMA)</span>
                <span className={styles.statValue}>
                  {formatSignedMoney(Math.round(detail.company.dailyNetEma))}
                </span>
              </div>
              <div className={styles.stat}>
                <span className={styles.statLabel}>Dividend</span>
                <span className={styles.statValue}>
                  {formatMoney(detail.listing.dividendPerShare)} / share ·{" "}
                  {detail.listing.dividendFrequency}
                </span>
              </div>
              {detail.holdingsMine > 0 ? (
                <div className={styles.stat}>
                  <span className={styles.statLabel}>Your profit and loss</span>
                  <span
                    className={
                      changeTone(detail.positionPnl) === "up"
                        ? styles.pctUp
                        : changeTone(detail.positionPnl) === "down"
                          ? styles.pctDown
                          : styles.statValue
                    }
                  >
                    {formatSignedMoney(detail.positionPnl)}
                    {detail.positionPnlPct != null
                      ? ` (${formatPct(detail.positionPnlPct)})`
                      : ""}
                    {" · avg "}
                    {formatMoney(detail.avgCost)}
                  </span>
                </div>
              ) : null}
            </section>

            {detail.listing.status === "listed" ? (
              <section className={styles.tradePanel}>
                <label className={styles.tradeLabel} htmlFor="stock-qty">
                  Shares
                </label>
                <div className={styles.tradeRow}>
                  <input
                    id="stock-qty"
                    className={styles.input}
                    inputMode="numeric"
                    value={qty}
                    onChange={(e) => setQty(e.target.value)}
                    aria-label="Share quantity"
                  />
                  <button
                    type="button"
                    className={styles.btnBuy}
                    disabled={busy || buyHint != null}
                    onClick={() => void onBuy()}
                  >
                    <BusyLabel busy={busy} idle="Buy" pending="…" />
                  </button>
                  <button
                    type="button"
                    className={styles.btnSell}
                    disabled={busy || sellHint != null}
                    onClick={() => void onSell()}
                  >
                    Sell
                  </button>
                </div>
                <p className={styles.hint}>
                  You can trade {formatMoney(detail.sharesRemainingToday)} more
                  shares of this title today. Buys and sells count together.
                  The count resets at midnight.
                </p>
                {detail.canBuy ? (
                  <p className={styles.hint}>
                    You can buy up to {formatMoney(detail.maxBuyQty)} shares
                    now.
                  </p>
                ) : null}
                {detail.canSell ? (
                  <p className={styles.hint}>
                    You can sell up to {formatMoney(detail.maxSellQty)} shares
                    now.
                  </p>
                ) : null}
                {buyHint ? <p className={styles.hint}>{buyHint}</p> : null}
                {sellHint && sellHint !== buyHint ? (
                  <p className={styles.hint}>{sellHint}</p>
                ) : null}
              </section>
            ) : (
              <p className={styles.hint}>
                This title left the market. Charts stay available in the
                archive.
              </p>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}

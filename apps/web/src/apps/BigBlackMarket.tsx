import { useCallback, useEffect, useId, useRef, useState } from "react";
import type {
  MarketListing,
  MarketPacketOption,
  MarketStatusResponse,
} from "@h4ck/shared";
import {
  BIG_BLACK_MARKET_FEE_RATE,
  BIG_BLACK_MARKET_PRICE,
  NPC_DATA_SALE_PRICE_PER_UNIT,
  bigBlackMarketBuyerTotal,
} from "@h4ck/shared";
import {
  buyMarketListing,
  cancelMarketListing,
  createMarketListing,
  fetchMarket,
  sellPacketNpc,
} from "../api/client";
import { EntityName } from "../components/EntityName";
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

function subjectKindLabel(kind: MarketPacketOption["subjectKind"]): string {
  if (kind === "player") return "Player";
  if (kind === "npc") return "Person";
  if (kind === "company") return "Company";
  if (kind === "state") return "Nation";
  return kind;
}

function packetLabel(
  p: Pick<MarketPacketOption, "subjectLabel" | "qty" | "subjectKind">,
): string {
  return `${p.subjectLabel} · ×${p.qty} · ${subjectKindLabel(p.subjectKind)}`;
}

/** Themed packet picker — native <select> clashes with BBM chrome. */
function PacketPicker({
  options,
  value,
  onChange,
  disabled,
}: {
  options: MarketPacketOption[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const selected = options.find((p) => p.id === value) ?? options[0] ?? null;

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!wrapRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className={styles.picker} ref={wrapRef}>
      <button
        type="button"
        className={styles.pickerTrigger}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        disabled={disabled || options.length === 0}
        onClick={() => setOpen((v) => !v)}
      >
        <span className={styles.pickerValue}>
          {selected ? packetLabel(selected) : "Select data"}
        </span>
        <span className={styles.pickerChevron} aria-hidden="true">
          {open ? "▴" : "▾"}
        </span>
      </button>
      {open ? (
        <ul
          id={listId}
          className={styles.pickerMenu}
          role="listbox"
          aria-label="Listable data"
        >
          {options.map((p) => {
            const active = p.id === (selected?.id ?? "");
            return (
              <li key={p.id} role="presentation">
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={styles.pickerOption}
                  data-active={active ? "true" : "false"}
                  onClick={() => {
                    onChange(p.id);
                    setOpen(false);
                  }}
                >
                  <span className={styles.pickerOptionTitle}>
                    <EntityName>{p.subjectLabel}</EntityName>
                  </span>
                  <span className={styles.pickerOptionMeta}>
                    ×{p.qty} · {subjectKindLabel(p.subjectKind)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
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
      setError("Pick data to list");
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

  async function onSellNpc(id: string) {
    setBusy(`npc:${id}`);
    setError(null);
    try {
      await sellPacketNpc(id);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "NPC sale failed");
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
        <button
          type="button"
          className={styles.back}
          onClick={onClose}
          aria-label="Back"
          title="Back"
        >
          ←
        </button>
        <div>
          <p className={styles.brand}>BigBlackMarket</p>
          <p className={styles.tagline}>Turn data into money</p>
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
              {`Unlock from Store for ${formatMoney(BIG_BLACK_MARKET_PRICE)}. Sell to an NPC now, or list for players.`}
            </p>
            <details className={styles.metaDetails}>
              <summary>Details</summary>
              <p className={styles.meta}>
                {`NPC buyer pays ${formatMoney(NPC_DATA_SALE_PRICE_PER_UNIT)} per data unit. On player sales, buyer and seller each pay a ${Math.round(BIG_BLACK_MARKET_FEE_RATE * 100)}% fee.`}
              </p>
            </details>
          </section>
        ) : null}

        {data?.installed ? (
          <>
            <p className={styles.note}>
              Sell stolen data here for money and free Disk space.
            </p>
            <p className={styles.meta}>
              Wallet {formatMoney(data.money)} · Disk {data.memory.used}/
              {data.memory.cap}
              {data.memory.full ? " · Disk full (buying blocked)" : ""} ·{" "}
              {data.listings.length} listings
            </p>
            <details className={styles.metaDetails}>
              <summary>Details</summary>
              <p className={styles.meta}>
                Listings expire after {data.listingTtlDays} days. {data.note}
              </p>
            </details>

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
                    No active listings. List data from the Sell tab.
                  </p>
                ) : (
                  <ul className={styles.list}>
                    {data.listings.map((row) => (
                      <li key={row.id} className={styles.row}>
                        <div className={styles.rowInfo}>
                          <p className={styles.rowTitle}>
                            <EntityName>{row.subjectLabel}</EntityName> · ×
                            {row.dataQty}
                          </p>
                          <p className={styles.rowMeta}>
                            <EntityName>{row.sellerNick}</EntityName>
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
                              data.money < bigBlackMarketBuyerTotal(row.price)
                            }
                            aria-busy={busy === `buy:${row.id}`}
                            onClick={() => void onBuy(row)}
                          >
                            <BusyLabel
                              busy={busy === `buy:${row.id}`}
                              idle={`Buy · ${formatMoney(bigBlackMarketBuyerTotal(row.price))}`}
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
              <>
                <section className={styles.panel}>
                  <h2 className={styles.panelTitle}>
                    Sell to NPC now ·{" "}
                    {formatMoney(NPC_DATA_SALE_PRICE_PER_UNIT)}/unit
                  </h2>
                  <p className={styles.hint}>
                    Instant cash. Data leaves your Disk now. Cancel a listing
                    first if that stack is already published.
                  </p>
                  {listable.length === 0 ? (
                    <p className={styles.empty}>
                      No sellable data. Steal data in H4CK first (and cancel
                      any active listing).
                    </p>
                  ) : (
                    <ul className={styles.list}>
                      {listable.map((p) => (
                        <li key={p.id} className={styles.row}>
                          <div className={styles.rowInfo}>
                            <p className={styles.rowTitle}>
                              <EntityName>{p.subjectLabel}</EntityName> · ×
                              {p.qty}
                            </p>
                            <p className={styles.rowMeta}>
                              {subjectKindLabel(p.subjectKind)} · NPC quote{" "}
                              {formatMoney(p.npcSaleQuote)}
                            </p>
                          </div>
                          <button
                            type="button"
                            className={styles.primary}
                            disabled={busy !== null || p.npcSaleQuote <= 0}
                            aria-busy={busy === `npc:${p.id}`}
                            onClick={() => void onSellNpc(p.id)}
                          >
                            <BusyLabel
                              busy={busy === `npc:${p.id}`}
                              idle={`Sell NPC · ${formatMoney(p.npcSaleQuote)}`}
                              pending="Selling…"
                            />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className={styles.panel}>
                  <h2 className={styles.panelTitle}>List for players</h2>
                  <p className={styles.hint}>
                    Post a price for other players. Data stays on your Disk
                    until someone buys.
                  </p>
                  <details className={styles.metaDetails}>
                    <summary>Details</summary>
                    <p className={styles.hint}>
                      Listings expire after {data.listingTtlDays} days. Buyer
                      and seller each pay a{" "}
                      {Math.round(
                        (data.feeRate ?? BIG_BLACK_MARKET_FEE_RATE) * 100,
                      )}
                      % fee on sale.
                    </p>
                  </details>
                  {listable.length === 0 ? (
                    <p className={styles.empty}>
                      No listable data. Steal data in H4CK first (and cancel
                      any active listing).
                    </p>
                  ) : (
                    <>
                      <div className={styles.label}>
                        <span id="bbm-packet-label">Data</span>
                        <PacketPicker
                          options={listable}
                          value={packetId}
                          onChange={setPacketId}
                          disabled={busy !== null}
                        />
                      </div>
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
              </>
            )}
          </>
        ) : null}
      </main>
    </div>
  );
}

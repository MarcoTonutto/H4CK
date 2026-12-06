import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type {
  MarketListing,
  MarketPacketOption,
  MarketStatusResponse,
  TargetKind,
} from "@h4ck/shared";
import {
  BIG_BLACK_MARKET_FEE_RATE,
  BIG_BLACK_MARKET_PRICE,
  NPC_DATA_SALE_PRICE_PER_UNIT,
  bigBlackMarketBuyerTotal,
  npcSalePrice,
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

interface SellGroup {
  key: string;
  subjectKind: TargetKind;
  subjectId: string;
  subjectLabel: string;
  qty: number;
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

function groupKey(kind: TargetKind, id: string): string {
  return `${kind}:${id}`;
}

/** Sum listable packets into one row per subject (local only). */
function buildSellGroups(packets: MarketPacketOption[]): SellGroup[] {
  const map = new Map<string, SellGroup>();
  for (const p of packets) {
    if (p.listed || !p.usableForScamSale) continue;
    const key = groupKey(p.subjectKind, p.subjectId);
    const existing = map.get(key);
    if (existing) {
      existing.qty += p.qty;
    } else {
      map.set(key, {
        key,
        subjectKind: p.subjectKind,
        subjectId: p.subjectId,
        subjectLabel: p.subjectLabel,
        qty: p.qty,
      });
    }
  }
  return [...map.values()].sort((a, b) => {
    if (b.qty !== a.qty) return b.qty - a.qty;
    return a.subjectLabel.localeCompare(b.subjectLabel);
  });
}

function targetDataLabel(g: SellGroup): string {
  return `${g.subjectLabel} · ${g.qty} data · ${subjectKindLabel(g.subjectKind)}`;
}

/** Themed group picker with local search filter (no server calls). */
function GroupPicker({
  groups,
  value,
  onChange,
  disabled,
}: {
  groups: SellGroup[];
  value: string;
  onChange: (key: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const selected = groups.find((g) => g.key === value) ?? groups[0] ?? null;

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter((g) => {
      const hay = `${g.subjectLabel} ${subjectKindLabel(g.subjectKind)}`.toLowerCase();
      return hay.includes(q);
    });
  }, [groups, filter]);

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

  useEffect(() => {
    if (open) {
      setFilter("");
      queueMicrotask(() => searchRef.current?.focus());
    }
  }, [open]);

  return (
    <div className={styles.picker} ref={wrapRef}>
      <button
        type="button"
        className={styles.pickerTrigger}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        disabled={disabled || groups.length === 0}
        onClick={() => setOpen((v) => !v)}
      >
        <span className={styles.pickerValue}>
          {selected ? targetDataLabel(selected) : "Select a target"}
        </span>
        <span className={styles.pickerChevron} aria-hidden="true">
          {open ? "▴" : "▾"}
        </span>
      </button>
      {open ? (
        <div className={styles.pickerMenuWrap}>
          <input
            ref={searchRef}
            className={styles.pickerSearch}
            type="search"
            value={filter}
            placeholder="Search your targets"
            aria-label="Search your targets"
            onChange={(e) => setFilter(e.target.value)}
            onClick={(e) => e.stopPropagation()}
          />
          <ul
            id={listId}
            className={styles.pickerMenu}
            role="listbox"
            aria-label="Your data by target"
          >
            {filtered.length === 0 ? (
              <li className={styles.pickerEmpty}>No matching targets</li>
            ) : (
              filtered.map((g) => {
                const active = g.key === (selected?.key ?? "");
                return (
                  <li key={g.key} role="presentation">
                    <button
                      type="button"
                      role="option"
                      aria-selected={active}
                      className={styles.pickerOption}
                      data-active={active ? "true" : "false"}
                      onClick={() => {
                        onChange(g.key);
                        setOpen(false);
                      }}
                    >
                      <span className={styles.pickerOptionTitle}>
                        <EntityName>{g.subjectLabel}</EntityName>
                      </span>
                      <span className={styles.pickerOptionMeta}>
                        {g.qty} data · {subjectKindLabel(g.subjectKind)}
                      </span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function SellSwitch({
  on,
  disabled,
  label,
  onToggle,
}: {
  on: boolean;
  disabled?: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className={styles.sellSwitch}
      data-on={on}
      disabled={disabled}
      aria-pressed={on}
      aria-label={label}
      onClick={onToggle}
    >
      <span className={styles.sellSwitchKnob} />
    </button>
  );
}

export function BigBlackMarketApp({ onClose }: Props) {
  const [data, setData] = useState<MarketStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [groupKeySelected, setGroupKeySelected] = useState("");
  const [qty, setQty] = useState(1);
  const [pricePerUnit, setPricePerUnit] = useState("130");
  const [sellToPlayers, setSellToPlayers] = useState(false);
  const [tab, setTab] = useState<"browse" | "sell">("browse");

  const groups = useMemo(
    () => buildSellGroups(data?.listablePackets ?? []),
    [data?.listablePackets],
  );

  const selectedGroup =
    groups.find((g) => g.key === groupKeySelected) ?? groups[0] ?? null;

  const reload = useCallback(async () => {
    const status = await fetchMarket();
    setData(status);
    setError(null);
    const nextGroups = buildSellGroups(status.listablePackets);
    setGroupKeySelected((prev) => {
      if (prev && nextGroups.some((g) => g.key === prev)) return prev;
      return nextGroups[0]?.key ?? "";
    });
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

  // Clamp qty when the selected group changes or shrinks after a sale.
  useEffect(() => {
    if (!selectedGroup) {
      setQty(1);
      return;
    }
    setQty((prev) => {
      const max = selectedGroup.qty;
      if (prev < 1) return 1;
      if (prev > max) return max;
      return prev;
    });
  }, [selectedGroup]);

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

  async function onSell() {
    if (!selectedGroup) {
      setError("Pick a target to sell data on");
      return;
    }
    const sellQty = Math.floor(qty);
    if (!Number.isInteger(sellQty) || sellQty < 1 || sellQty > selectedGroup.qty) {
      setError(`Choose how many data to sell (1 to ${selectedGroup.qty})`);
      return;
    }

    if (sellToPlayers) {
      const perUnit = Number(pricePerUnit);
      if (!Number.isInteger(perUnit) || perUnit < 0) {
        setError("Price per data must be a whole number of 0 or more");
        return;
      }
      const totalPrice = perUnit * sellQty;
      setBusy("sell");
      setError(null);
      try {
        await createMarketListing({
          subjectKind: selectedGroup.subjectKind,
          subjectId: selectedGroup.subjectId,
          qty: sellQty,
          price: totalPrice,
        });
        setTab("browse");
        await reload();
      } catch (err) {
        setError(err instanceof Error ? err.message : "List failed");
      } finally {
        setBusy(null);
      }
      return;
    }

    setBusy("sell");
    setError(null);
    try {
      await sellPacketNpc({
        subjectKind: selectedGroup.subjectKind,
        subjectId: selectedGroup.subjectId,
        qty: sellQty,
      });
      await reload();
    } catch (err) {
        setError(err instanceof Error ? err.message : "Sale failed");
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

  const maxQty = selectedGroup?.qty ?? 1;
  const perUnitParsed = Number(pricePerUnit);
  const perUnitOk = Number.isInteger(perUnitParsed) && perUnitParsed >= 0;
  const npcQuote = selectedGroup ? npcSalePrice(qty) : 0;
  const listTotal =
    selectedGroup && perUnitOk ? perUnitParsed * qty : 0;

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
          <p className={styles.tagline}>Turn your data into money.</p>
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
              {`Unlock in Store for ${formatMoney(BIG_BLACK_MARKET_PRICE)}. Then sell data for money.`}
            </p>
            <details className={styles.metaDetails}>
              <summary>Details</summary>
              <p className={styles.meta}>
                {`Sell now for ${formatMoney(NPC_DATA_SALE_PRICE_PER_UNIT)} per data, or list for players. On player sales, buyer and seller each pay a ${Math.round(BIG_BLACK_MARKET_FEE_RATE * 100)}% fee.`}
              </p>
            </details>
          </section>
        ) : null}

        {data?.installed ? (
          <>
            <p className={styles.note}>
              Turn your data into money. Selling also frees Disk space.
            </p>
            <p className={styles.meta}>
              Money {formatMoney(data.money)} · Disk {data.memory.used}/
              {data.memory.cap}
              {data.memory.full ? " · Disk full (you cannot buy)" : ""} ·{" "}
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
              <section className={styles.panel}>
                <h2 className={styles.panelTitle}>Sell data</h2>
                <p className={styles.hint}>
                  {selectedGroup
                    ? `Sell ${qty} of your ${maxQty} data on ${selectedGroup.subjectLabel}.`
                    : "Choose a target, how much data to sell, then sell now or list for players."}
                </p>
                {groups.length === 0 ? (
                  <p className={styles.empty}>
                    No data to sell. Steal data in H4CK first. If a listing is
                    active, cancel it first.
                  </p>
                ) : (
                  <>
                    <div className={styles.label}>
                      <span id="bbm-group-label">Target</span>
                      <GroupPicker
                        groups={groups}
                        value={selectedGroup?.key ?? ""}
                        onChange={setGroupKeySelected}
                        disabled={busy !== null}
                      />
                    </div>

                    <div className={styles.label}>
                      <span id="bbm-qty-label">
                        How many data · {qty} of {maxQty}
                      </span>
                      <div className={styles.qtyRow}>
                        <input
                          className={styles.range}
                          type="range"
                          min={1}
                          max={maxQty}
                          step={1}
                          value={Math.min(qty, maxQty)}
                          disabled={busy !== null}
                          aria-labelledby="bbm-qty-label"
                          onChange={(e) => setQty(Number(e.target.value))}
                        />
                        <input
                          className={styles.qtyInput}
                          type="number"
                          min={1}
                          max={maxQty}
                          step={1}
                          value={qty}
                          disabled={busy !== null}
                          aria-label="How many data"
                          onChange={(e) => {
                            const next = Number(e.target.value);
                            if (!Number.isFinite(next)) return;
                            setQty(Math.floor(next));
                          }}
                        />
                      </div>
                    </div>

                    <div className={styles.switchRow}>
                      <div className={styles.switchCopy}>
                        <p className={styles.switchTitle}>Sell to players</p>
                        <p className={styles.switchHint}>
                          {sellToPlayers
                            ? "List for players. Data stays on Disk until someone buys."
                            : `Sell now for ${formatMoney(NPC_DATA_SALE_PRICE_PER_UNIT)} per data.`}
                        </p>
                      </div>
                      <SellSwitch
                        on={sellToPlayers}
                        disabled={busy !== null}
                        label="Sell to players"
                        onToggle={() => setSellToPlayers((v) => !v)}
                      />
                    </div>

                    {sellToPlayers ? (
                      <>
                        <label className={styles.label}>
                          Price per data
                          <input
                            className={styles.input}
                            type="number"
                            min={0}
                            step={1}
                            value={pricePerUnit}
                            disabled={busy !== null}
                            onChange={(e) => setPricePerUnit(e.target.value)}
                          />
                        </label>
                        <p className={styles.meta}>
                          Listing total {formatMoney(listTotal)}. Buyer and
                          seller each pay a{" "}
                          {Math.round(
                            (data.feeRate ?? BIG_BLACK_MARKET_FEE_RATE) * 100,
                          )}
                          % fee when it sells.
                        </p>
                      </>
                    ) : (
                      <p className={styles.meta}>
                        You get {formatMoney(npcQuote)} now
                      </p>
                    )}

                    <button
                      type="button"
                      className={styles.primary}
                      disabled={
                        busy !== null ||
                        !selectedGroup ||
                        qty < 1 ||
                        qty > maxQty ||
                        (sellToPlayers && !perUnitOk)
                      }
                      aria-busy={busy === "sell"}
                      onClick={() => void onSell()}
                    >
                      <BusyLabel
                        busy={busy === "sell"}
                        idle={
                          sellToPlayers
                            ? `List for players · ${formatMoney(listTotal)}`
                            : `Sell now · ${formatMoney(npcQuote)}`
                        }
                        pending={sellToPlayers ? "Listing…" : "Selling…"}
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

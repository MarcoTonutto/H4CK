import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import type {
  HackTarget,
  MarketBounty,
  MarketBountySubjectKind,
  MarketListing,
  MarketPacketOption,
  MarketStatusResponse,
  TargetKind,
  AmarketStatusResponse,
  VirusStatusResponse,
} from "@h4ck/shared";
import {
  BIG_BLACK_MARKET_FEE_RATE,
  BIG_BLACK_MARKET_PRICE,
  NPC_DATA_SALE_PRICE_PER_UNIT,
  bigBlackMarketBuyerTotal,
  bigBlackMarketSellerPayout,
  npcSalePrice,
} from "@h4ck/shared";
import {
  buyMarketListing,
  cancelMarketBounty,
  cancelMarketListing,
  createMarketBounty,
  createMarketListing,
  fetchAmarket,
  fetchMarket,
  fetchVirus,
  fillMarketBounty,
  searchH4ckTargets,
  sellPacketNpcBatch,
} from "../api/client";
import {
  BbmBountyExtras,
  BbmCardStore,
  BbmInventory,
  BbmSellExtras,
  BbmStoreFilters,
} from "./BbmCollectibles";
import { DataIcon, CamouflagedVirusIcon } from "./BbmInventoryIcons";
import { PlayerName } from "../components/PlayerName";
import { SubjectName } from "../components/SubjectName";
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
  if (hours < 48) {
    return `${hours} ${hours === 1 ? "hour" : "hours"} left`;
  }
  const days = Math.ceil(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"} left`;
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
                        <SubjectName
                          label={g.subjectLabel}
                          kind={g.subjectKind}
                        />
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

type BountyKindTab = "player" | "company" | "nation";

function bountyKindLabel(kind: MarketBountySubjectKind): string {
  if (kind === "player") return "Player";
  if (kind === "company") return "Company";
  return "Nation";
}

export function BigBlackMarketApp({ onClose }: Props) {
  const [data, setData] = useState<MarketStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [groupKeySelected, setGroupKeySelected] = useState("");
  const [qty, setQty] = useState(1);
  /** NPC multi-sell: selected targets and qty per group key. */
  const [npcSelection, setNpcSelection] = useState<
    Record<string, { on: boolean; qty: number }>
  >({});
  const [pricePerUnit, setPricePerUnit] = useState("130");
  const [sellToPlayers, setSellToPlayers] = useState(false);
  const [tab, setTab] = useState<"store" | "inventory" | "sell" | "bounty">(
    "store",
  );
  const [cards, setCards] = useState<AmarketStatusResponse | null>(null);
  const [viruses, setViruses] = useState<VirusStatusResponse | null>(null);
  const [storeKind, setStoreKind] = useState<"all" | "data" | "cards" | "viruses">(
    "all",
  );
  const [storeQuery, setStoreQuery] = useState("");
  const [inventoryKind, setInventoryKind] = useState<
    "all" | "data" | "cards" | "viruses"
  >("all");
  const [inventoryQuery, setInventoryQuery] = useState("");

  const [bountyKind, setBountyKind] = useState<BountyKindTab>("player");
  const [bountyQuery, setBountyQuery] = useState("");
  const [bountyHits, setBountyHits] = useState<HackTarget[]>([]);
  const [bountySearchBusy, setBountySearchBusy] = useState(false);
  const [bountyTarget, setBountyTarget] = useState<HackTarget | null>(null);
  const [bountyQty, setBountyQty] = useState(10);
  const [bountyPricePerUnit, setBountyPricePerUnit] = useState("130");

  const groups = useMemo(
    () => buildSellGroups(data?.listablePackets ?? []),
    [data?.listablePackets],
  );

  const selectedGroup =
    groups.find((g) => g.key === groupKeySelected) ?? groups[0] ?? null;

  const reload = useCallback(async () => {
    const status = await fetchMarket();
    setData(status);
    if (status.installed) {
      try {
        setCards(await fetchAmarket());
      } catch {
        setCards(null);
      }
      try {
        setViruses(await fetchVirus());
      } catch {
        setViruses(null);
      }
    } else {
      setCards(null);
      setViruses(null);
    }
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

  // Keep NPC multi-select in sync with available groups.
  useEffect(() => {
    setNpcSelection((prev) => {
      const next: Record<string, { on: boolean; qty: number }> = {};
      for (const g of groups) {
        const old = prev[g.key];
        const qtyKept = old ? Math.min(Math.max(1, old.qty), g.qty) : g.qty;
        next[g.key] = {
          on: old?.on ?? false,
          qty: qtyKept,
        };
      }
      return next;
    });
  }, [groups]);

  useEffect(() => {
    setBountyTarget(null);
    setBountyHits([]);
    setBountyQuery("");
  }, [bountyKind]);

  useEffect(() => {
    if (tab !== "bounty" || bountyKind !== "nation") return;
    let cancelled = false;
    setBountySearchBusy(true);
    searchH4ckTargets({ kind: "nation", limit: 40 })
      .then((res) => {
        if (!cancelled) setBountyHits(res.results);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Could not load nations",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setBountySearchBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, bountyKind]);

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

  async function onSearchBountyTarget() {
    const q = bountyQuery.trim();
    if (bountyKind !== "nation" && q.length < 1) {
      setError("Type a name to search");
      return;
    }
    setBountySearchBusy(true);
    setError(null);
    try {
      const category =
        bountyKind === "player"
          ? "person"
          : bountyKind === "company"
            ? "company"
            : "nation";
      const res = await searchH4ckTargets({
        kind: category,
        q: bountyKind === "nation" ? q || undefined : q,
        limit: 40,
      });
      const hits =
        bountyKind === "player"
          ? res.results.filter((t) => t.kind === "player")
          : bountyKind === "company"
            ? res.results.filter((t) => t.kind === "company")
            : res.results.filter((t) => t.kind === "state");
      setBountyHits(hits);
      if (hits.length === 0) {
        setError("No matching targets");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed");
    } finally {
      setBountySearchBusy(false);
    }
  }

  async function onPostBounty() {
    if (!bountyTarget) {
      setError("Pick a target for the bounty");
      return;
    }
    if (
      bountyTarget.kind !== "player" &&
      bountyTarget.kind !== "company" &&
      bountyTarget.kind !== "state"
    ) {
      setError("Bounties cover players, companies, or nations only");
      return;
    }
    const wantQty = Math.floor(bountyQty);
    if (!Number.isInteger(wantQty) || wantQty < 1) {
      setError("Quantity must be a whole number of 1 or more");
      return;
    }
    const perUnit = Number(bountyPricePerUnit);
    if (!Number.isInteger(perUnit) || perUnit < 0) {
      setError("Price per data must be a whole number of 0 or more");
      return;
    }
    const totalPrice = perUnit * wantQty;
    const escrow = bigBlackMarketBuyerTotal(totalPrice);
    if (data && data.money < escrow) {
      setError(
        `Not enough money. Need ${formatMoney(escrow)} (price plus fee)`,
      );
      return;
    }
    setBusy("bounty-post");
    setError(null);
    try {
      await createMarketBounty({
        subjectKind: bountyTarget.kind,
        subjectId: bountyTarget.id,
        qty: wantQty,
        price: totalPrice,
      });
      setBountyTarget(null);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not post bounty");
    } finally {
      setBusy(null);
    }
  }

  async function onCancelBounty(bounty: MarketBounty) {
    setBusy(`bounty-cancel:${bounty.id}`);
    setError(null);
    try {
      await cancelMarketBounty(bounty.id);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cancel failed");
    } finally {
      setBusy(null);
    }
  }

  async function onFillBounty(bounty: MarketBounty) {
    setBusy(`bounty-fill:${bounty.id}`);
    setError(null);
    try {
      await fillMarketBounty(bounty.id);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Fill failed");
    } finally {
      setBusy(null);
    }
  }

  async function onSell() {
    if (sellToPlayers) {
      if (!selectedGroup) {
        setError("Pick a target to sell data on");
        return;
      }
      const sellQty = Math.floor(qty);
      if (
        !Number.isInteger(sellQty) ||
        sellQty < 1 ||
        sellQty > selectedGroup.qty
      ) {
        setError(`Choose how many data to sell (1 to ${selectedGroup.qty})`);
        return;
      }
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
        setTab("store");
        await reload();
      } catch (err) {
        setError(err instanceof Error ? err.message : "List failed");
      } finally {
        setBusy(null);
      }
      return;
    }

    const lines = groups
      .filter((g) => npcSelection[g.key]?.on)
      .map((g) => {
        const sel = npcSelection[g.key]!;
        return {
          subjectKind: g.subjectKind,
          subjectId: g.subjectId,
          qty: Math.floor(sel.qty),
          max: g.qty,
          label: g.subjectLabel,
        };
      });
    if (lines.length === 0) {
      setError("Select at least one target to sell");
      return;
    }
    for (const line of lines) {
      if (
        !Number.isInteger(line.qty) ||
        line.qty < 1 ||
        line.qty > line.max
      ) {
        setError(
          `Choose how many data to sell on ${line.label} (1 to ${line.max})`,
        );
        return;
      }
    }

    setBusy("sell");
    setError(null);
    try {
      await sellPacketNpcBatch({
        lines: lines.map((line) => ({
          subjectKind: line.subjectKind,
          subjectId: line.subjectId,
          qty: line.qty,
        })),
      });
      setNpcSelection((prev) => {
        const next: Record<string, { on: boolean; qty: number }> = {};
        for (const [key, val] of Object.entries(prev)) {
          next[key] = { on: false, qty: val.qty };
        }
        return next;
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
  const listTotal =
    selectedGroup && perUnitOk ? perUnitParsed * qty : 0;
  const npcBatchLines = groups
    .filter((g) => npcSelection[g.key]?.on)
    .map((g) => {
      const selQty = Math.floor(npcSelection[g.key]?.qty ?? 0);
      return {
        key: g.key,
        label: g.subjectLabel,
        qty: selQty,
        paid: npcSalePrice(Math.max(0, selQty)),
      };
    });
  const npcBatchQty = npcBatchLines.reduce((sum, line) => sum + line.qty, 0);
  const npcBatchPaid = npcSalePrice(npcBatchQty);
  const bountyPerUnitParsed = Number(bountyPricePerUnit);
  const bountyPerUnitOk =
    Number.isInteger(bountyPerUnitParsed) && bountyPerUnitParsed >= 0;
  const bountyTotal =
    bountyPerUnitOk && bountyQty >= 1 ? bountyPerUnitParsed * bountyQty : 0;
  const bountyEscrow = bigBlackMarketBuyerTotal(bountyTotal);
  const bounties = data?.bounties ?? [];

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
        <div className={styles.brandBlock}>
          <p className={styles.brand}>BigBlackMarket</p>
          <p className={styles.tagline}>Data, cards, and viruses. One inventory.</p>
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
                {`Sell now for ${formatMoney(NPC_DATA_SALE_PRICE_PER_UNIT)} per data, or list for players. On player sales, buyer and seller each pay a ${Math.round(BIG_BLACK_MARKET_FEE_RATE * 100)} percent fee.`}
              </p>
            </details>
          </section>
        ) : null}

        {data?.installed ? (
          <>
            <p className={styles.note}>
              The only market and inventory. Data, cards, and viruses live here.
              Selling data also frees Disk space.
            </p>
            <p className={styles.meta}>
              Money {formatMoney(data.money)} · Disk {data.memory.used}/
              {data.memory.cap}
              {data.memory.full ? " · Disk full (you cannot buy)" : ""} ·{" "}
              {data.listings.length} listings · {bounties.length} bounties
            </p>
            <details className={styles.metaDetails}>
              <summary>Details</summary>
              <p className={styles.meta}>
                Listings and bounties expire after {data.listingTtlDays} days.{" "}
                {data.note}
              </p>
            </details>

            <div className={styles.tabs} role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "store"}
                className={styles.tab}
                data-active={tab === "store"}
                onClick={() => setTab("store")}
              >
                Store
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "inventory"}
                className={styles.tab}
                data-active={tab === "inventory"}
                onClick={() => setTab("inventory")}
              >
                Inventory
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
              <button
                type="button"
                role="tab"
                aria-selected={tab === "bounty"}
                className={styles.tab}
                data-active={tab === "bounty"}
                onClick={() => setTab("bounty")}
              >
                Bounty
              </button>
            </div>

            {tab === "store" ? (
              <>
              <BbmStoreFilters
                kind={storeKind}
                query={storeQuery}
                onKind={setStoreKind}
                onQuery={setStoreQuery}
              />
              {storeKind === "all" || storeKind === "data" ? (
              <section className={styles.panel}>
                <h2 className={styles.panelTitle}>Data listings</h2>
                {data.listings.filter((row) => {
                  const q = storeQuery.trim().toLowerCase();
                  if (!q) return true;
                  return `${row.subjectLabel} ${row.sellerNick}`.toLowerCase().includes(q);
                }).length === 0 ? (
                  <p className={styles.empty}>
                    No matching data listings. List data from the Sell tab.
                  </p>
                ) : (
                  <ul className={styles.list}>
                    {data.listings
                      .filter((row) => {
                        const q = storeQuery.trim().toLowerCase();
                        if (!q) return true;
                        return `${row.subjectLabel} ${row.sellerNick}`
                          .toLowerCase()
                          .includes(q);
                      })
                      .map((row) => (
                      <li key={row.id} className={styles.row}>
                        {row.mine && row.camouflagedVirus ? (
                          <CamouflagedVirusIcon />
                        ) : (
                          <DataIcon />
                        )}
                        <div className={styles.rowInfo}>
                          <p className={styles.rowTitle}>
                            <SubjectName
                              label={row.subjectLabel}
                              kind={row.subjectKind}
                            />{" "}
                            · ×{row.dataQty}
                          </p>
                          <p className={styles.rowMeta}>
                            <PlayerName nick={row.sellerNick} />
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
              ) : null}
              {(storeKind === "all" ||
                storeKind === "cards" ||
                storeKind === "viruses") &&
              cards ? (
                <BbmCardStore
                  cards={cards}
                  query={storeQuery}
                  kind={storeKind}
                  busy={busy}
                  money={data.money}
                  onReload={reload}
                  onError={setError}
                  setBusy={setBusy}
                />
              ) : null}
              {(storeKind === "cards" || storeKind === "viruses") && !cards ? (
                <p className={styles.empty}>Card album is unavailable.</p>
              ) : null}
              </>
            ) : null}

            {tab === "inventory" ? (
              <BbmInventory
                packets={data.listablePackets.map((packet) => ({
                  id: packet.id,
                  subjectLabel: packet.subjectLabel,
                  qty: packet.qty,
                  listed: packet.listed,
                }))}
                viruses={viruses?.inventory ?? []}
                cards={cards}
                query={inventoryQuery}
                kind={inventoryKind}
                onKind={setInventoryKind}
                onQuery={setInventoryQuery}
              />
            ) : null}

            {tab === "sell" ? (
              <>
              <section className={styles.panel}>
                <h2 className={styles.panelTitle}>Sell data</h2>
                <p className={styles.hint}>
                  {sellToPlayers
                    ? selectedGroup
                      ? `List ${qty} of your ${maxQty} data on ${selectedGroup.subjectLabel}.`
                      : "Choose a target and how much data to list for players."
                    : "Select targets and how much data on each, then sell in one sale."}
                </p>
                {groups.length === 0 ? (
                  <p className={styles.empty}>
                    No data to sell. Steal data in H4CK first. If a listing is
                    active, cancel it first.
                  </p>
                ) : (
                  <>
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
                          )}{" "}
                          percent fee when it sells.
                        </p>

                        <button
                          type="button"
                          className={styles.primary}
                          disabled={
                            busy !== null ||
                            !selectedGroup ||
                            qty < 1 ||
                            qty > maxQty ||
                            !perUnitOk
                          }
                          aria-busy={busy === "sell"}
                          onClick={() => void onSell()}
                        >
                          <BusyLabel
                            busy={busy === "sell"}
                            idle={`List for players · ${formatMoney(listTotal)}`}
                            pending="Listing…"
                          />
                        </button>
                      </>
                    ) : (
                      <>
                        <ul className={styles.npcSelectList} aria-label="Data to sell">
                          {groups.map((g) => {
                            const sel = npcSelection[g.key] ?? {
                              on: false,
                              qty: g.qty,
                            };
                            const lineQty = Math.min(
                              Math.max(1, Math.floor(sel.qty)),
                              g.qty,
                            );
                            return (
                              <li key={g.key} className={styles.npcSelectRow}>
                                <label className={styles.npcSelectCheck}>
                                  <input
                                    type="checkbox"
                                    checked={sel.on}
                                    disabled={busy !== null}
                                    onChange={(e) => {
                                      const on = e.target.checked;
                                      setNpcSelection((prev) => ({
                                        ...prev,
                                        [g.key]: {
                                          on,
                                          qty: prev[g.key]?.qty ?? g.qty,
                                        },
                                      }));
                                    }}
                                  />
                                  <span className={styles.npcSelectName}>
                                    <SubjectName
                                      label={g.subjectLabel}
                                      kind={g.subjectKind}
                                    />
                                    <span className={styles.npcSelectMeta}>
                                      {g.qty} held ·{" "}
                                      {subjectKindLabel(g.subjectKind)}
                                    </span>
                                  </span>
                                </label>
                                <div className={styles.npcSelectQty}>
                                  <input
                                    className={styles.qtyInput}
                                    type="number"
                                    min={1}
                                    max={g.qty}
                                    step={1}
                                    value={lineQty}
                                    disabled={busy !== null || !sel.on}
                                    aria-label={`How many data on ${g.subjectLabel}`}
                                    onChange={(e) => {
                                      const next = Number(e.target.value);
                                      if (!Number.isFinite(next)) return;
                                      setNpcSelection((prev) => ({
                                        ...prev,
                                        [g.key]: {
                                          on: prev[g.key]?.on ?? false,
                                          qty: Math.floor(next),
                                        },
                                      }));
                                    }}
                                  />
                                  <span className={styles.npcSelectLinePay}>
                                    {formatMoney(npcSalePrice(lineQty))}
                                  </span>
                                </div>
                              </li>
                            );
                          })}
                        </ul>

                        <div className={styles.npcBatchSummary}>
                          <p className={styles.meta}>
                            {npcBatchLines.length === 0
                              ? "Nothing selected."
                              : `${npcBatchLines.length} target${
                                  npcBatchLines.length === 1 ? "" : "s"
                                } · ${npcBatchQty} data · you get ${formatMoney(
                                  npcBatchPaid,
                                )}`}
                          </p>
                          {npcBatchLines.length > 0 ? (
                            <ul className={styles.npcBatchLines}>
                              {npcBatchLines.map((line) => (
                                <li key={line.key}>
                                  {line.label} · {line.qty} ·{" "}
                                  {formatMoney(line.paid)}
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </div>

                        <button
                          type="button"
                          className={styles.primary}
                          disabled={
                            busy !== null ||
                            npcBatchLines.length === 0 ||
                            npcBatchQty < 1
                          }
                          aria-busy={busy === "sell"}
                          onClick={() => void onSell()}
                        >
                          <BusyLabel
                            busy={busy === "sell"}
                            idle={`Sell now · ${formatMoney(npcBatchPaid)}`}
                            pending="Selling…"
                          />
                        </button>
                      </>
                    )}
                  </>
                )}
              </section>
              <BbmSellExtras
                cards={cards}
                viruses={viruses}
                busy={busy}
                onReload={reload}
                onError={setError}
                setBusy={setBusy}
              />
              </>
            ) : null}

            {tab === "bounty" ? (
              <>
                <section className={styles.panel}>
                  <h2 className={styles.panelTitle}>Active bounties</h2>
                  <p className={styles.hint}>
                    Post a buy order for exact data on a player, company, or
                    nation. Anyone with that much data can fill it at your
                    price. You pay the listing total plus fee up front; cancel
                    refunds you.
                  </p>
                  {bounties.length === 0 ? (
                    <p className={styles.empty}>
                      No active bounties. Post one below.
                    </p>
                  ) : (
                    <ul className={styles.list}>
                      {bounties.map((row) => {
                        const canFill =
                          !row.mine && row.viewerOwnedQty >= row.dataQty;
                        return (
                          <li key={row.id} className={styles.row}>
                            <div className={styles.rowInfo}>
                              <p className={styles.rowTitle}>
                                <SubjectName
                                  label={row.subjectLabel}
                                  kind={row.subjectKind}
                                />{" "}
                                · ×{row.dataQty}
                              </p>
                              <p className={styles.rowMeta}>
                                <PlayerName nick={row.posterNick} />
                                {row.mine ? " (you)" : ""} ·{" "}
                                {bountyKindLabel(row.subjectKind)} ·{" "}
                                {formatMoney(row.price)} · you hold{" "}
                                {row.viewerOwnedQty} ·{" "}
                                {formatExpiry(row.expiresAt)}
                              </p>
                            </div>
                            {row.mine ? (
                              <button
                                type="button"
                                className={styles.secondary}
                                disabled={busy !== null}
                                aria-busy={
                                  busy === `bounty-cancel:${row.id}`
                                }
                                onClick={() => void onCancelBounty(row)}
                              >
                                <BusyLabel
                                  busy={busy === `bounty-cancel:${row.id}`}
                                  idle="Cancel"
                                  pending="…"
                                />
                              </button>
                            ) : (
                              <button
                                type="button"
                                className={styles.primary}
                                disabled={busy !== null || !canFill}
                                aria-busy={busy === `bounty-fill:${row.id}`}
                                onClick={() => void onFillBounty(row)}
                              >
                                <BusyLabel
                                  busy={busy === `bounty-fill:${row.id}`}
                                  idle={
                                    canFill
                                      ? `Fill · ${formatMoney(bigBlackMarketSellerPayout(row.price))}`
                                      : `Need ×${row.dataQty}`
                                  }
                                  pending="Filling…"
                                />
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>

                <section className={styles.panel}>
                  <h2 className={styles.panelTitle}>Post a bounty</h2>
                  <div className={styles.kindTabs} role="tablist">
                    {(
                      [
                        ["player", "Player"],
                        ["company", "Company"],
                        ["nation", "Nation"],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        className={styles.kindTab}
                        data-active={bountyKind === id}
                        aria-selected={bountyKind === id}
                        disabled={busy !== null}
                        onClick={() => setBountyKind(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className={styles.label}>
                    <span>Search target</span>
                    <div className={styles.searchRow}>
                      <input
                        className={styles.input}
                        type="search"
                        value={bountyQuery}
                        placeholder={
                          bountyKind === "nation"
                            ? "Filter nations (optional)"
                            : bountyKind === "company"
                              ? "Company name"
                              : "Player nick"
                        }
                        disabled={busy !== null || bountySearchBusy}
                        onChange={(e) => setBountyQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void onSearchBountyTarget();
                          }
                        }}
                      />
                      <button
                        type="button"
                        className={styles.secondary}
                        disabled={busy !== null || bountySearchBusy}
                        onClick={() => void onSearchBountyTarget()}
                      >
                        <BusyLabel
                          busy={bountySearchBusy}
                          idle="Search"
                          pending="…"
                        />
                      </button>
                    </div>
                  </div>

                  {bountyHits.length > 0 ? (
                    <ul className={styles.list}>
                      {bountyHits.map((hit) => {
                        const active = bountyTarget?.id === hit.id;
                        return (
                          <li key={`${hit.kind}:${hit.id}`} className={styles.row}>
                            <div className={styles.rowInfo}>
                              <p className={styles.rowTitle}>
                                <SubjectName
                                  label={hit.label}
                                  kind={hit.kind}
                                />
                              </p>
                              <p className={styles.rowMeta}>
                                {subjectKindLabel(hit.kind)}
                              </p>
                            </div>
                            <button
                              type="button"
                              className={
                                active ? styles.primary : styles.secondary
                              }
                              disabled={busy !== null}
                              onClick={() => setBountyTarget(hit)}
                            >
                              {active ? "Selected" : "Select"}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}

                  {bountyTarget ? (
                    <p className={styles.meta}>
                      Target:{" "}
                      <SubjectName
                        label={bountyTarget.label}
                        kind={bountyTarget.kind}
                      />{" "}
                      ({subjectKindLabel(bountyTarget.kind)})
                    </p>
                  ) : (
                    <p className={styles.meta}>Pick a target from search.</p>
                  )}

                  <div className={styles.label}>
                    <span id="bbm-bounty-qty-label">
                      How many data · {bountyQty}
                    </span>
                    <input
                      className={styles.qtyInput}
                      type="number"
                      min={1}
                      step={1}
                      value={bountyQty}
                      disabled={busy !== null}
                      aria-labelledby="bbm-bounty-qty-label"
                      onChange={(e) => {
                        const next = Number(e.target.value);
                        if (!Number.isFinite(next)) return;
                        setBountyQty(Math.max(1, Math.floor(next)));
                      }}
                    />
                  </div>

                  <label className={styles.label}>
                    Price per data
                    <input
                      className={styles.input}
                      type="number"
                      min={0}
                      step={1}
                      value={bountyPricePerUnit}
                      disabled={busy !== null}
                      onChange={(e) => setBountyPricePerUnit(e.target.value)}
                    />
                  </label>
                  <p className={styles.meta}>
                    Total {formatMoney(bountyTotal)}. Escrow{" "}
                    {formatMoney(bountyEscrow)} (includes your{" "}
                    {Math.round(
                      (data.feeRate ?? BIG_BLACK_MARKET_FEE_RATE) * 100,
                    )}{" "}
                    percent fee). Filler receives{" "}
                    {formatMoney(bigBlackMarketSellerPayout(bountyTotal))} after
                    their fee.
                  </p>

                  <button
                    type="button"
                    className={styles.primary}
                    disabled={
                      busy !== null ||
                      !bountyTarget ||
                      bountyQty < 1 ||
                      !bountyPerUnitOk ||
                      data.money < bountyEscrow
                    }
                    aria-busy={busy === "bounty-post"}
                    onClick={() => void onPostBounty()}
                  >
                    <BusyLabel
                      busy={busy === "bounty-post"}
                      idle={`Post bounty · ${formatMoney(bountyEscrow)}`}
                      pending="Posting…"
                    />
                  </button>
                </section>
                <BbmBountyExtras
                  cards={cards}
                  virusBounties={data.virusBounties ?? []}
                  busy={busy}
                  onReload={reload}
                  onError={setError}
                  setBusy={setBusy}
                />
              </>
            ) : null}
          </>
        ) : null}
      </main>
    </div>
  );
}

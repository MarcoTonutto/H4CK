import { useCallback, useEffect, useState } from "react";
import type {
  HackTarget,
  MarketBounty,
  MarketBountySubjectKind,
  MarketPacketOption,
  MarketStatusResponse,
  AmarketPackKind,
  AmarketStatusResponse,
  VirusStatusResponse,
} from "@h4ck/shared";
import {
  BIG_BLACK_MARKET_FEE_RATE,
  BIG_BLACK_MARKET_PRICE,
  NPC_DATA_SALE_PRICE_PER_UNIT,
  bigBlackMarketBuyerTotal,
  bigBlackMarketSellerPayout,
} from "@h4ck/shared";
import {
  buyMarketListing,
  cancelMarketBounty,
  cancelMarketListing,
  createMarketBounty,
  fetchAmarket,
  fetchMarket,
  fetchVirus,
  fillMarketBounty,
  searchH4ckTargets,
} from "../api/client";
import {
  BbmBountyExtras,
  BbmInventory,
  BbmItemDetail,
  BbmStore,
  BbmStoreFilters,
  type BbmDetailTarget,
} from "./BbmCollectibles";
import { PlayerName } from "../components/PlayerName";
import { SubjectName } from "../components/SubjectName";
import { BusyLabel, LoadingBlock, Skeleton } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import {
  AmarketPackOpening,
  type PackRevealCard,
} from "./AmarketPackOpening";
import styles from "./BigBlackMarket.module.css";
import { formatMoney, parseGroupedInteger } from "../lib/formatMoney";

interface Props {
  onClose: () => void;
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
  const [tab, setTab] = useState<"store" | "inventory" | "bounty">("store");
  const [detail, setDetail] = useState<BbmDetailTarget | null>(null);
  const [cards, setCards] = useState<AmarketStatusResponse | null>(null);
  const [viruses, setViruses] = useState<VirusStatusResponse | null>(null);
  const [storeKind, setStoreKind] = useState<
    "all" | "data" | "cards" | "viruses" | "packs" | "parts" | "specials"
  >("all");
  const [storeQuery, setStoreQuery] = useState("");
  const [inventoryKind, setInventoryKind] = useState<
    "all" | "data" | "cards" | "viruses" | "packs" | "parts" | "specials"
  >("all");
  const [packOpen, setPackOpen] = useState<{
    kind: AmarketPackKind;
    cards: PackRevealCard[];
  } | null>(null);
  const [inventoryQuery, setInventoryQuery] = useState("");
  const [dataBountyChoices, setDataBountyChoices] = useState<
    Record<string, string>
  >({});

  const [bountyKind, setBountyKind] = useState<BountyKindTab>("player");
  const [bountyQuery, setBountyQuery] = useState("");
  const [bountyHits, setBountyHits] = useState<HackTarget[]>([]);
  const [bountySearchBusy, setBountySearchBusy] = useState(false);
  const [bountyTarget, setBountyTarget] = useState<HackTarget | null>(null);
  const [bountyQty, setBountyQty] = useState(10);
  const [bountyPricePerUnit, setBountyPricePerUnit] = useState("130");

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
    const perUnit =
      bountyPricePerUnit.trim() === ""
        ? 0
        : parseGroupedInteger(bountyPricePerUnit);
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

  async function onFillBounty(bounty: MarketBounty, infectedPacketId?: string) {
    setBusy(`bounty-fill:${bounty.id}`);
    setError(null);
    try {
      await fillMarketBounty(bounty.id, infectedPacketId);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Fill failed");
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

  const bountyPerUnitParsed =
    bountyPricePerUnit.trim() === ""
      ? 0
      : parseGroupedInteger(bountyPricePerUnit);
  const bountyPerUnitOk =
    Number.isInteger(bountyPerUnitParsed) && bountyPerUnitParsed >= 0;
  const bountyTotal =
    bountyPerUnitOk && bountyQty >= 1 ? bountyPerUnitParsed * bountyQty : 0;
  const bountyEscrow = bigBlackMarketBuyerTotal(bountyTotal);
  const bounties = data?.bounties ?? [];

  function openTab(next: "store" | "inventory" | "bounty") {
    setDetail(null);
    setTab(next);
  }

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
          <p className={styles.tagline}>
            Data, cards, packs, parts, and viruses. One inventory.
          </p>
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
              The only market and inventory. Data, cards, packs, parts, and
              viruses live here. Game cards and parts are sold in Amarket.
              Selling data also frees Disk space.
            </p>
            <p className={styles.meta}>
              Money {formatMoney(data.money)} · Disk {formatMoney(data.memory.used)}/
              {formatMoney(data.memory.cap)}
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
                onClick={() => openTab("store")}
              >
                Store
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "inventory"}
                className={styles.tab}
                data-active={tab === "inventory"}
                onClick={() => openTab("inventory")}
              >
                Inventory
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "bounty"}
                className={styles.tab}
                data-active={tab === "bounty"}
                onClick={() => openTab("bounty")}
              >
                Bounty
              </button>
            </div>

            {detail ? (
              <>
                <button
                  type="button"
                  className={`${styles.secondary} ${styles.detailBack}`}
                  disabled={busy !== null}
                  onClick={() => {
                    if (detail.kind === "card" && detail.fromBinder) {
                      setDetail({ kind: "binder" });
                      return;
                    }
                    setDetail(null);
                  }}
                >
                  {detail.kind === "card" && detail.fromBinder
                    ? "Back to Binder"
                    : "Back to inventory"}
                </button>
                <BbmItemDetail
                  target={detail}
                  packets={data.listablePackets}
                  listings={data.listings}
                  viruses={viruses?.inventory ?? []}
                  cards={cards}
                  feeRate={data.feeRate ?? BIG_BLACK_MARKET_FEE_RATE}
                  busy={busy}
                  onReload={reload}
                  onError={setError}
                  setBusy={setBusy}
                  onOpen={setDetail}
                  onPackOpened={(opened, kind) => {
                    // `cards` is still the album from before this pack.
                    const ownedBefore = new Set(
                      (cards?.series ?? [])
                        .flatMap((series) => series.cards)
                        .filter((card) => card.qty > 0)
                        .map((card) => card.cardId),
                    );
                    setPackOpen({
                      kind,
                      cards: opened.cards.map((card) => ({
                        ...card,
                        isNew: !ownedBefore.has(card.cardId),
                      })),
                    });
                    setDetail(null);
                  }}
                />
              </>
            ) : null}
            {packOpen ? (
              <AmarketPackOpening
                kind={packOpen.kind}
                cards={packOpen.cards}
                onClose={() => setPackOpen(null)}
                onOpenAnother={() => {
                  setPackOpen(null);
                  setTab("inventory");
                  setInventoryKind("packs");
                  setInventoryQuery("");
                }}
              />
            ) : null}

            {!detail && tab === "store" ? (
              <>
              <BbmStoreFilters
                kind={storeKind}
                query={storeQuery}
                onKind={setStoreKind}
                onQuery={setStoreQuery}
              />
              <BbmStore
                dataListings={data.listings}
                cards={cards}
                query={storeQuery}
                kind={storeKind}
                busy={busy}
                money={data.money}
                diskFull={data.memory.full}
                onBuyData={async (listing) => {
                  await buyMarketListing(listing.id);
                }}
                onCancelData={async (listing) => {
                  await cancelMarketListing(listing.id);
                }}
                onReload={reload}
                onError={setError}
                setBusy={setBusy}
              />
              </>
            ) : null}

            {!detail && tab === "inventory" ? (
              <BbmInventory
                packets={data.listablePackets}
                viruses={viruses?.inventory ?? []}
                cards={cards}
                query={inventoryQuery}
                kind={inventoryKind}
                busy={busy}
                onKind={setInventoryKind}
                onQuery={setInventoryQuery}
                onOpen={setDetail}
                onReload={reload}
                onError={setError}
                setBusy={setBusy}
              />
            ) : null}

            {!detail && tab === "bounty" ? (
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
                        const matching = (data?.listablePackets ?? []).filter(
                          (packet) =>
                            packet.subjectKind === row.subjectKind &&
                            packet.subjectId === row.subjectId &&
                            packet.usableForScamSale &&
                            !packet.listed &&
                            !packet.locked,
                        );
                        const infected = matching.filter(
                          (packet) =>
                            packet.infected && packet.qty === row.dataQty,
                        );
                        const hasInfected = (
                          data?.listablePackets ?? []
                        ).some(
                          (packet) =>
                            packet.subjectKind === row.subjectKind &&
                            packet.subjectId === row.subjectId &&
                            packet.infected,
                        );
                        const cleanQty = matching
                          .filter((packet) => !packet.infected)
                          .reduce((sum, packet) => sum + packet.qty, 0);
                        const choice = dataBountyChoices[row.id] ?? "";
                        const chosenInfected = infected.find(
                          (packet) => packet.id === choice,
                        );
                        const canFill =
                          !row.mine &&
                          (hasInfected
                            ? Boolean(chosenInfected) ||
                              (choice === "clean" && cleanQty >= row.dataQty)
                            : row.viewerOwnedQty >= row.dataQty);
                        return (
                          <li key={row.id} className={styles.row}>
                            <div className={styles.rowInfo}>
                              <p className={styles.rowTitle}>
                                <SubjectName
                                  label={row.subjectLabel}
                                  kind={row.subjectKind}
                                />{" "}
                                · ×{formatMoney(row.dataQty)}
                              </p>
                              <p className={styles.rowMeta}>
                                <PlayerName nick={row.posterNick} />
                                {row.mine ? " (you)" : ""} ·{" "}
                                {bountyKindLabel(row.subjectKind)} ·{" "}
                                {formatMoney(row.price)} · you hold{" "}
                                {formatMoney(row.viewerOwnedQty)} ·{" "}
                                {formatExpiry(row.expiresAt)}
                              </p>
                              {!row.mine && hasInfected ? (
                                <select
                                  className={styles.input}
                                  style={{ width: "100%", marginTop: 8 }}
                                  aria-label={`Data to deliver for ${row.subjectLabel} bounty`}
                                  value={choice}
                                  disabled={busy !== null}
                                  onChange={(e) =>
                                    setDataBountyChoices((previous) => ({
                                      ...previous,
                                      [row.id]: e.target.value,
                                    }))
                                  }
                                >
                                  <option value="">Choose data</option>
                                  {cleanQty >= row.dataQty ? (
                                    <option value="clean">
                                      {row.subjectLabel} · {formatMoney(cleanQty)} data
                                    </option>
                                  ) : null}
                                  {infected.map((packet, index) => (
                                    <option key={packet.id} value={packet.id}>
                                      {row.subjectLabel} · {formatMoney(packet.qty)} infected
                                      data
                                      {infected.length > 1
                                        ? ` (${index + 1})`
                                        : ""}
                                    </option>
                                  ))}
                                </select>
                              ) : null}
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
                                onClick={() =>
                                  void onFillBounty(row, chosenInfected?.id)
                                }
                              >
                                <BusyLabel
                                  busy={busy === `bounty-fill:${row.id}`}
                                  idle={
                                    canFill
                                      ? `Fill · ${formatMoney(bigBlackMarketSellerPayout(row.price))}`
                                      : `Need ×${formatMoney(row.dataQty)}`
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
                      How many data · {formatMoney(bountyQty)}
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

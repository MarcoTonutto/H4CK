import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  BIG_BLACK_MARKET_FEE_RATE,
  MARKET_LISTING_MIN_PRICE,
  MARKET_LISTING_TTL_DAYS,
  NPC_DATA_SALE_PRICE_PER_UNIT,
  VIRUS_TYPE_IDS,
  VIRUS_TYPE_NAMES,
  isValidMarketListingPrice,
  isVirusTypeId,
  amarketCardBuyerTotal,
  bigBlackMarketBuyerTotal,
  npcSalePrice,
  type AmarketBountyView,
  type AmarketInfectedCardView,
  type AmarketOpenPackResponse,
  type AmarketPackKind,
  type AmarketStatusResponse,
  type MarketListing,
  type MarketPacketOption,
  type MarketVirusBounty,
  type VirusItemStatus,
  type VirusItemView,
  type VirusTypeId,
} from "@h4ck/shared";
import {
  buyAmarketListing,
  buyObjectListing,
  cancelAmarketBounty,
  cancelAmarketListing,
  cancelMarketListing,
  cancelMarketVirusBounty,
  cancelObjectListing,
  createAmarketBounty,
  createAmarketListing,
  createMarketListing,
  createMarketVirusBounty,
  createObjectListing,
  fillAmarketBounty,
  fillMarketVirusBounty,
  listVirusOnMarket,
  openAmarketPack,
  sellPacketNpc,
  sellPacketNpcBatch,
  setInventoryLock,
} from "../api/client";
import { BusyLabel } from "../components/Loading";
import { PlayerName } from "../components/PlayerName";
import { SubjectName } from "../components/SubjectName";
import {
  CamouflagedVirusIcon,
  DataDossier,
  PackArt,
  ServerPart,
  VirusUsb,
} from "./BbmInventoryIcons";
import {
  findInventoryDataGroup,
  groupInventoryDataByTarget,
  inventoryDataGroupStatus,
  type InventoryDataGroup,
} from "../lib/bbmInventoryGroups";
import {
  BBM_DATA_LONG_PRESS_MOVE_CANCEL_PX,
  BBM_DATA_LONG_PRESS_MS,
  BBM_SELL_BATCH_MAX_LINES,
  inventoryDataCanSelect,
  inventorySelectAllState,
  pruneInventorySelection,
  selectAllUnlockedInventoryData,
  selectedInventoryDataGroups,
  selectedInventoryDataSale,
} from "../lib/bbmInventorySelect";
import styles from "./BigBlackMarket.module.css";
import { formatMoney, parseGroupedInteger } from "../lib/formatMoney";
import { AmarketCard3D, AmarketCardTilt } from "./AmarketCard3D";
import { VanitySpecialModel } from "./VanitySpecialModel";


function virusStatusLabel(status: VirusItemStatus): string {
  if (status === "ready") return "Ready";
  if (status === "camouflaged") return "Camouflaged";
  if (status === "camouflaging") return "Camouflaging";
  if (status === "listed_market" || status === "listed_amarket") {
    return "Listed on BigBlackMarket";
  }
  if (status === "crafting") return "Crafting";
  if (status === "in_mail") return "In Mail";
  return status;
}

type StoreKind =
  | "all"
  | "data"
  | "cards"
  | "viruses"
  | "packs"
  | "parts"
  | "specials";

export function BbmStoreFilters({
  kind,
  query,
  onKind,
  onQuery,
}: {
  kind: StoreKind;
  query: string;
  onKind: (kind: StoreKind) => void;
  onQuery: (query: string) => void;
}) {
  return (
    <div className={styles.filterBlock}>
      <div
        className={styles.filterTabs}
        role="tablist"
        aria-label="Store filters"
      >
        {(
          [
            ["all", "All"],
            ["data", "Data"],
            ["cards", "Cards"],
            ["viruses", "Viruses"],
            ["packs", "Packs"],
            ["parts", "Parts"],
            ["specials", "Specials"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={kind === id}
            className={styles.filterTab}
            data-active={kind === id ? "true" : "false"}
            onClick={() => onKind(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <label className={styles.label}>
        Search
        <input
          className={styles.input}
          type="search"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          placeholder="Name, seller, or type"
        />
      </label>
    </div>
  );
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

type StoreTile =
  | {
      key: string;
      kind: "data";
      sortName: string;
      listing: MarketListing;
      qty: number;
      buyerPays: number;
    }
  | {
      key: string;
      kind: "card-listing";
      sortName: string;
      listingId: string;
      cardName: string;
      rarity: string;
      imagePath: string;
      qty: number;
      buyerPays: number;
    }
  | {
      key: string;
      kind: "virus";
      sortName: string;
      listingId: string;
      virusName: string;
      virusType: string;
      sellerNick: string;
      mine: boolean;
      qty: number;
      buyerPays: number;
    }
  | {
      key: string;
      kind: "object";
      sortName: string;
      listingId: string;
      name: string;
      objectKind: "pack" | "component" | "special";
      packKind?: AmarketPackKind;
      specialId?: string;
      media?: "3d" | "2d";
      assetPath?: string;
      previewPath?: string;
      componentKind?: string;
      componentLevel?: number;
      sellerNick: string;
      mine: boolean;
      qty: number;
      buyerPays: number;
      hasVirus?: boolean;
    };

function CardVirusStatus({ hasVirus }: { hasVirus: boolean }) {
  return (
    <span
      className={hasVirus ? styles.cardVirusAttached : styles.cardVirusNone}
      data-testid="bbm-card-virus-status"
    >
      {hasVirus ? "Virus attached" : "No virus attached"}
    </span>
  );
}

export function BbmStore({
  dataListings,
  cards,
  query,
  kind,
  busy,
  money,
  diskFull,
  onBuyData,
  onCancelData,
  onReload,
  onError,
  setBusy,
}: {
  dataListings: MarketListing[];
  cards: AmarketStatusResponse | null;
  query: string;
  kind: StoreKind;
  busy: string | null;
  money: number;
  diskFull: boolean;
  onBuyData: (listing: MarketListing) => Promise<void>;
  onCancelData: (listing: MarketListing) => Promise<void>;
  onReload: () => Promise<void>;
  onError: (message: string) => void;
  setBusy: (value: string | null) => void;
}) {
  const q = query.trim().toLowerCase();
  const showData = kind === "all" || kind === "data";
  const showCards = kind === "all" || kind === "cards";
  const showViruses = kind === "all" || kind === "viruses";
  const showPacks = kind === "all" || kind === "packs";
  const showParts = kind === "all" || kind === "parts";
  const showSpecials = kind === "all" || kind === "specials";

  const tiles: StoreTile[] = [];

  if (showData) {
    for (const listing of dataListings) {
      if (
        q &&
        !`${listing.subjectLabel} ${listing.sellerNick}`.toLowerCase().includes(q)
      ) {
        continue;
      }
      tiles.push({
        key: `data:${listing.id}`,
        kind: "data",
        sortName: listing.subjectLabel,
        listing,
        qty: listing.dataQty,
        buyerPays: bigBlackMarketBuyerTotal(listing.price),
      });
    }
  }

  if (showCards && cards) {
    for (const listing of cards.listings) {
      if (listing.mine) continue;
      if (listing.listingKind === "virus") continue;
      if (
        q &&
        !`${listing.cardName} ${listing.rarity}`.toLowerCase().includes(q)
      ) {
        continue;
      }
      tiles.push({
        key: `listing:${listing.id}`,
        kind: "card-listing",
        sortName: listing.cardName,
        listingId: listing.id,
        cardName: listing.cardName,
        rarity: listing.rarity,
        imagePath: listing.imagePath,
        qty: listing.qty,
        buyerPays: amarketCardBuyerTotal(listing.price),
      });
    }
  }

  if (showViruses && cards) {
    for (const listing of cards.listings) {
      if (listing.listingKind !== "virus") continue;
      const virusName = listing.virusName ?? listing.cardName;
      if (
        q &&
        !`${virusName} ${listing.sellerNick}`.toLowerCase().includes(q)
      ) {
        continue;
      }
      tiles.push({
        key: `virus:${listing.id}`,
        kind: "virus",
        sortName: virusName,
        listingId: listing.id,
        virusName,
        virusType: listing.virusType ?? "",
        sellerNick: listing.sellerNick,
        mine: listing.mine,
        qty: listing.qty,
        buyerPays: amarketCardBuyerTotal(listing.price),
      });
    }
  }

  if ((showPacks || showParts || showSpecials) && cards?.objectListings) {
    for (const listing of cards.objectListings) {
      if (listing.objectKind === "pack" && !showPacks) continue;
      if (listing.objectKind === "component" && !showParts) continue;
      if (listing.objectKind === "special" && !showSpecials) continue;
      if (
        q &&
        !`${listing.name} ${listing.sellerNick}`.toLowerCase().includes(q)
      ) {
        continue;
      }
      tiles.push({
        key: `object:${listing.id}`,
        kind: "object",
        sortName: listing.name,
        listingId: listing.id,
        name: listing.name,
        objectKind: listing.objectKind,
        packKind: listing.packKind,
        componentKind: listing.componentKind,
        componentLevel: listing.componentLevel,
        specialId: listing.specialId,
        media: listing.media,
        assetPath: listing.assetPath,
        previewPath: listing.previewPath,
        sellerNick: listing.sellerNick,
        mine: listing.mine,
        qty: 1,
        buyerPays: amarketCardBuyerTotal(listing.price),
        hasVirus: listing.hasVirus,
      });
    }
  }

  tiles.sort((left, right) => {
    const byName = left.sortName.localeCompare(right.sortName);
    if (byName !== 0) return byName;
    if (left.buyerPays !== right.buyerPays) {
      return left.buyerPays - right.buyerPays;
    }
    return left.key.localeCompare(right.key);
  });

  async function run(key: string, action: () => Promise<void>) {
    setBusy(key);
    try {
      await action();
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(null);
    }
  }

  const cardsUnavailable =
    (kind === "cards" || kind === "viruses") && cards == null;

  return (
    <section className={styles.panel} data-testid="bbm-store-listings">
      {cardsUnavailable ? (
        <p className={styles.empty}>Card album is unavailable.</p>
      ) : tiles.length === 0 ? (
        <p className={styles.empty}>No matching listings.</p>
      ) : (
        <ul className={styles.cardGrid}>
          {tiles.map((tile) => (
            <li
              key={tile.key}
              className={styles.cardTile}
              data-testid="bbm-store-item"
              data-kind={tile.kind}
            >
              <div className={styles.cardTilePreview}>
                {tile.kind === "card-listing" ? (
                  <img
                    src={tile.imagePath}
                    alt={tile.cardName}
                    data-testid="bbm-store-card-preview"
                  />
                ) : tile.kind === "virus" ? (
                  isVirusTypeId(tile.virusType) ? (
                    <VirusUsb virusType={tile.virusType} size="store" />
                  ) : null
                ) : tile.kind === "object" ? (
                  tile.objectKind === "pack" && tile.packKind ? (
                    <PackArt kind={tile.packKind} size="store" />
                  ) : tile.objectKind === "component" &&
                  tile.componentKind &&
                  tile.componentLevel ? (
                    <ServerPart
                      kind={tile.componentKind}
                      level={tile.componentLevel}
                      size="store"
                    />
                  ) : tile.objectKind === "special" &&
                    tile.assetPath &&
                    tile.previewPath &&
                    tile.media ? (
                    <VanitySpecialModel
                      assetPath={tile.assetPath}
                      previewPath={tile.previewPath}
                      media={tile.media}
                      size="store"
                    />
                  ) : (
                    <span>
                      {tile.objectKind === "special" ? "Special" : "Part"}
                    </span>
                  )
                ) : tile.listing.mine && tile.listing.camouflagedVirus ? (
                  <CamouflagedVirusIcon />
                ) : (
                  <DataDossier kind={tile.listing.subjectKind} size="store" />
                )}
              </div>
              <strong>
                {tile.kind === "data" ? (
                  <SubjectName
                    label={tile.listing.subjectLabel}
                    kind={tile.listing.subjectKind}
                  />
                ) : tile.kind === "virus" ? (
                  tile.virusName
                ) : tile.kind === "object" ? (
                  tile.name
                ) : (
                  tile.cardName
                )}
              </strong>
              <span>
                {tile.kind === "card-listing"
                  ? `${tile.rarity} · ×${formatMoney(tile.qty)}`
                  : `×${formatMoney(tile.qty)}`}
              </span>
              {tile.kind === "data" ? (
                <>
                  <span>
                    <PlayerName nick={tile.listing.sellerNick} />
                    {tile.listing.mine ? " (you)" : ""}
                  </span>
                  <span>{formatExpiry(tile.listing.expiresAt)}</span>
                </>
              ) : null}
              {tile.kind === "virus" || tile.kind === "object" ? (
                <span>
                  <PlayerName nick={tile.sellerNick} />
                  {tile.mine ? " (you)" : ""}
                </span>
              ) : null}
              {tile.kind === "object" && tile.mine && tile.hasVirus !== undefined ? (
                <CardVirusStatus hasVirus={tile.hasVirus} />
              ) : null}
              <span>{formatMoney(tile.buyerPays)}</span>
              {(tile.kind === "data" && tile.listing.mine) ||
              (tile.kind === "virus" && tile.mine) ||
              (tile.kind === "object" && tile.mine) ? (
                <button
                  type="button"
                  className={styles.secondary}
                  disabled={busy !== null}
                  onClick={() =>
                    void run(tile.key, async () => {
                      if (tile.kind === "data") {
                        await onCancelData(tile.listing);
                        return;
                      }
                      if (tile.kind === "object") {
                        await cancelObjectListing(tile.listingId);
                        return;
                      }
                      await cancelAmarketListing(tile.listingId);
                    })
                  }
                >
                  <BusyLabel
                    busy={busy === tile.key}
                    idle="Cancel"
                    pending="Cancelling…"
                  />
                </button>
              ) : (
                <button
                  type="button"
                  className={styles.primary}
                  disabled={
                    busy !== null ||
                    money < tile.buyerPays ||
                    (tile.kind === "data" && diskFull)
                  }
                  onClick={() =>
                    void run(tile.key, async () => {
                      if (tile.kind === "data") {
                        await onBuyData(tile.listing);
                        return;
                      }
                      if (tile.kind === "object") {
                        await buyObjectListing(tile.listingId);
                        return;
                      }
                      await buyAmarketListing(tile.listingId);
                    })
                  }
                >
                  <BusyLabel
                    busy={busy === tile.key}
                    idle="Buy"
                    pending="Buying…"
                  />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export type BbmDetailTarget =
  | {
      kind: "data";
      subjectKind: MarketPacketOption["subjectKind"];
      subjectId: string;
      packetId?: string;
    }
  | { kind: "virus"; id: string }
  | { kind: "card"; id: string; infectedCardId?: string; fromBinder?: boolean }
  | { kind: "binder" }
  | { kind: "pack"; id: string }
  | { kind: "component"; id: string }
  | { kind: "special"; id: string };

function DataInventoryRow({
  group,
  selected,
  onOpen,
  onToggleSelect,
}: {
  group: InventoryDataGroup;
  selected: boolean;
  onOpen: () => void;
  onToggleSelect: () => void;
}) {
  const canSelect = inventoryDataCanSelect(group);
  const pressRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    timer: ReturnType<typeof setTimeout> | null;
    longPressFired: boolean;
  } | null>(null);

  function clearPress() {
    const press = pressRef.current;
    if (press?.timer) clearTimeout(press.timer);
    pressRef.current = null;
  }

  function onPointerDown(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    clearPress();
    const press = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      timer: null as ReturnType<typeof setTimeout> | null,
      longPressFired: false,
    };
    if (canSelect) {
      press.timer = setTimeout(() => {
        press.timer = null;
        press.longPressFired = true;
        onToggleSelect();
      }, BBM_DATA_LONG_PRESS_MS);
    }
    pressRef.current = press;
  }

  function onPointerMove(event: PointerEvent<HTMLButtonElement>) {
    const press = pressRef.current;
    if (!press || press.pointerId !== event.pointerId || press.longPressFired) {
      return;
    }
    const dx = event.clientX - press.startX;
    const dy = event.clientY - press.startY;
    if (Math.hypot(dx, dy) >= BBM_DATA_LONG_PRESS_MOVE_CANCEL_PX) {
      clearPress();
    }
  }

  function onPointerUp(event: PointerEvent<HTMLButtonElement>) {
    const press = pressRef.current;
    if (!press || press.pointerId !== event.pointerId) return;
    const longPressFired = press.longPressFired;
    clearPress();
    if (!longPressFired) onOpen();
  }

  return (
    <li
      className={styles.dataSelectRow}
      data-selected={selected ? "true" : "false"}
      data-infected={group.infected ? "true" : "false"}
      data-testid="bbm-inventory-data-row"
    >
      {canSelect ? (
        <label className={styles.dataSelectCheck}>
          <input
            type="checkbox"
            checked={selected}
            aria-label={`Select data on ${group.subjectLabel}`}
            data-testid="bbm-inventory-data-check"
            onChange={() => onToggleSelect()}
            onClick={(event) => event.stopPropagation()}
          />
        </label>
      ) : (
        <span className={styles.dataSelectCheck} aria-hidden="true" />
      )}
      <button
        type="button"
        className={styles.dataSelectOpen}
        data-testid="bbm-inventory-data-open"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={clearPress}
        onContextMenu={(event) => {
          if (canSelect) event.preventDefault();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onOpen();
          }
        }}
      >
        <DataDossier kind={group.subjectKind} size="row" />
        <div className={styles.rowInfo}>
          <p className={styles.rowTitle}>
            {group.subjectLabel} · ×{formatMoney(group.qty)}
            {group.infected ? (
              <span className={styles.infectedBadge}>Infected</span>
            ) : null}
            {group.locked ? (
              <span className={styles.lockedBadge}>Locked</span>
            ) : null}
          </p>
          <p className={styles.rowMeta}>{inventoryDataGroupStatus(group)}</p>
        </div>
      </button>
    </li>
  );
}

export function BbmInventory({
  packets,
  viruses,
  cards,
  query,
  kind,
  busy,
  onKind,
  onQuery,
  onOpen,
  onReload,
  onError,
  setBusy,
}: {
  packets: MarketPacketOption[];
  viruses: VirusItemView[];
  cards: AmarketStatusResponse | null;
  query: string;
  kind: StoreKind;
  busy: string | null;
  onKind: (kind: StoreKind) => void;
  onQuery: (query: string) => void;
  onOpen: (target: BbmDetailTarget) => void;
  onReload: () => Promise<void>;
  onError: (message: string) => void;
  setBusy: (value: string | null) => void;
}) {
  const q = query.trim().toLowerCase();
  const dataRows = groupInventoryDataByTarget(packets).filter((group) =>
    !q ? true : group.subjectLabel.toLowerCase().includes(q),
  );
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [confirmingSale, setConfirmingSale] = useState(false);
  const selectAllRef = useRef<HTMLInputElement>(null);
  const sale = selectedInventoryDataSale(dataRows, selectedKeys);
  const selectedGroups = selectedInventoryDataGroups(dataRows, selectedKeys);
  const selectAllState = inventorySelectAllState(dataRows, selectedKeys);
  const selectableCount = dataRows.filter(inventoryDataCanSelect).length;

  useEffect(() => {
    setSelectedKeys((prev) => {
      const next = pruneInventorySelection(prev, dataRows);
      if (next.size === prev.size && [...next].every((key) => prev.has(key))) {
        return prev;
      }
      return next;
    });
  }, [packets, query]);

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = selectAllState === "some";
    }
  }, [selectAllState]);

  const sellBarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (sale.lines.length === 0) setConfirmingSale(false);
  }, [sale.lines.length]);

  useEffect(() => {
    if (!confirmingSale) return;
    sellBarRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [confirmingSale]);

  function toggleSelect(key: string) {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleSelectAll() {
    if (selectAllState === "all") {
      setSelectedKeys(new Set());
      return;
    }
    setSelectedKeys(selectAllUnlockedInventoryData(dataRows));
  }

  async function sellSelected() {
    if (sale.lines.length === 0) {
      onError("Select at least one data row to sell");
      return;
    }
    if (sale.lines.length > BBM_SELL_BATCH_MAX_LINES) {
      onError(
        `You can sell data from at most ${BBM_SELL_BATCH_MAX_LINES} rows in one sale`,
      );
      return;
    }
    setBusy("sell-data-batch");
    try {
      await sellPacketNpcBatch({ lines: sale.lines });
      setSelectedKeys(new Set());
      setConfirmingSale(false);
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not sell data");
    } finally {
      setBusy(null);
    }
  }
  const virusRows = viruses.filter((v) => {
    if (!q) return true;
    const name = v.youAreCreator || !v.camouflaged ? v.name : "Camouflaged item";
    return name.toLowerCase().includes(q);
  });
  const ownedCards =
    [
      ...(cards?.series.flatMap((series) =>
        series.cards
          .filter((card) => card.owned)
          .map((card) => ({
            ...card,
            seriesName: series.name,
            rarity: series.rarity,
          })),
      ) ?? []),
      ...(cards?.ultraCards ?? []).map((card) => ({
        ...card,
        seriesName: "Ultra Rare",
        rarity: "ultra",
        owned: true,
        cleanQty: card.qty,
        cleanListedQty: card.listedQty,
        cleanAvailableQty: card.availableQty,
      })),
    ];
  const cardRows = ownedCards.filter((card) =>
    !q ? true : `${card.name} ${card.seriesName}`.toLowerCase().includes(q),
  );

  return (
    <>
      <BbmStoreFilters
        kind={kind}
        query={query}
        onKind={onKind}
        onQuery={onQuery}
      />
      {kind === "all" || kind === "data" ? (
        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Data</h2>
          {dataRows.length === 0 ? (
            <p className={styles.empty}>No data in inventory.</p>
          ) : (
            <>
              <p className={styles.hint}>
                Use Select all unlocked data, tick a box, or hold a row. Then
                confirm the sale of the selected data in one sale for{" "}
                {formatMoney(NPC_DATA_SALE_PRICE_PER_UNIT)} per data. Locked
                data stays in inventory. Clean data and infected data stay on
                separate rows. A tap still opens the detail.
              </p>
              {selectableCount > 0 ? (
                <label
                  className={styles.dataSelectAll}
                  data-testid="bbm-inventory-data-select-all"
                >
                  <span className={styles.dataSelectCheck}>
                    <input
                      ref={selectAllRef}
                      type="checkbox"
                      checked={selectAllState === "all"}
                      disabled={busy !== null}
                      aria-label="Select all unlocked data"
                      onChange={() => toggleSelectAll()}
                    />
                  </span>
                  <span className={styles.dataSelectAllLabel}>
                    Select all unlocked data
                  </span>
                </label>
              ) : null}
              <ul className={`${styles.list} ${styles.dataSelectList}`}>
                {dataRows.map((group) => (
                  <DataInventoryRow
                    key={group.key}
                    group={group}
                    selected={selectedKeys.has(group.key)}
                    onToggleSelect={() => {
                      if (!inventoryDataCanSelect(group)) return;
                      toggleSelect(group.key);
                    }}
                    onOpen={() =>
                      onOpen({
                        kind: "data",
                        subjectKind: group.subjectKind,
                        subjectId: group.subjectId,
                        packetId: group.packetId,
                      })
                    }
                  />
                ))}
              </ul>
              {sale.lines.length > 0 ? (
                <div
                  ref={sellBarRef}
                  className={styles.dataSelectBar}
                  data-testid="bbm-inventory-data-sell-bar"
                >
                  <p className={styles.meta}>
                    {sale.lines.length} selected · {formatMoney(sale.qty)} data · you get{" "}
                    {formatMoney(sale.paid)}
                  </p>
                  {confirmingSale ? (
                    <>
                      <p className={styles.hint}>
                        Confirm this sale. Locked data is not included. The
                        buyer does not see whether a row has a virus.
                      </p>
                      <ul
                        className={styles.dataSelectConfirmList}
                        data-testid="bbm-inventory-data-confirm-list"
                      >
                        {selectedGroups.map((group) => (
                          <li key={group.key}>
                            {group.subjectLabel} · {formatMoney(group.availableQty)} data
                            {group.infected ? " · Infected" : ""}
                          </li>
                        ))}
                      </ul>
                      <div className={styles.dataSelectActions}>
                        <button
                          type="button"
                          className={styles.secondary}
                          disabled={busy !== null}
                          onClick={() => setConfirmingSale(false)}
                        >
                          Keep selection
                        </button>
                        <button
                          type="button"
                          className={styles.primary}
                          disabled={
                            busy !== null ||
                            sale.lines.length > BBM_SELL_BATCH_MAX_LINES
                          }
                          data-testid="bbm-inventory-data-sell-confirm"
                          onClick={() => void sellSelected()}
                        >
                          <BusyLabel
                            busy={busy === "sell-data-batch"}
                            idle={`Confirm sale · ${formatMoney(sale.paid)}`}
                            pending="Selling..."
                          />
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className={styles.dataSelectActions}>
                      <button
                        type="button"
                        className={styles.secondary}
                        disabled={busy !== null}
                        onClick={() => setSelectedKeys(new Set())}
                      >
                        Clear selection
                      </button>
                      <button
                        type="button"
                        className={styles.primary}
                        disabled={
                          busy !== null ||
                          sale.lines.length > BBM_SELL_BATCH_MAX_LINES
                        }
                        data-testid="bbm-inventory-data-sell"
                        onClick={() => setConfirmingSale(true)}
                      >
                        Sell now · {formatMoney(sale.paid)}
                      </button>
                    </div>
                  )}
                </div>
              ) : null}
            </>
          )}
        </section>
      ) : null}
      {kind === "all" || kind === "viruses" ? (
        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Viruses</h2>
          {virusRows.length === 0 ? (
            <p className={styles.empty}>No viruses in inventory.</p>
          ) : (
            <ul className={styles.list}>
              {virusRows.map((virus) => {
                const camouflaged = virus.camouflaged;
                return (
                  <li key={virus.id}>
                    <button
                      type="button"
                      className={styles.rowButton}
                      onClick={() => onOpen({ kind: "virus", id: virus.id })}
                    >
                      {camouflaged ? (
                        <CamouflagedVirusIcon />
                      ) : (
                        <VirusUsb virusType={virus.virusType} size="row" />
                      )}
                      <div className={styles.rowInfo}>
                        <p className={styles.rowTitle}>
                          {virus.youAreCreator || !virus.camouflaged
                            ? virus.name
                            : "Camouflaged item"}
                        </p>
                        <p className={styles.rowMeta}>
                          {virusStatusLabel(virus.status)}
                          {camouflaged && virus.status !== "camouflaged"
                            ? " · camouflaged"
                            : ""}
                          {virus.locked ? " · Locked" : ""}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      ) : null}
      {kind === "all" || kind === "cards" ? (
        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Cards</h2>
          {cards ? (
            <>
              {!q || "binder".includes(q) ? (
                <button
                  type="button"
                  className={styles.binderRow}
                  data-testid="bbm-inventory-binder"
                  onClick={() => onOpen({ kind: "binder" })}
                >
                  <div className={styles.rowInfo}>
                    <p className={styles.rowTitle}>Binder</p>
                    <p className={styles.rowMeta}>
                      Series progress. Cannot be sold, traded, or discarded.
                    </p>
                  </div>
                </button>
              ) : null}
              {cardRows.length === 0 &&
              (cards.ultraCards ?? []).filter((card) =>
                !q ? true : card.name.toLowerCase().includes(q),
              ).length === 0 ? (
                <p className={styles.empty}>No cards in inventory.</p>
              ) : (
                cards.series.map((series) => {
                  const ownedInSeries = series.cards.filter(
                    (card) =>
                      card.owned &&
                      cardRows.some((row) => row.cardId === card.cardId),
                  );
                  if (ownedInSeries.length === 0) return null;
                  return (
                    <div key={series.seriesId} className={styles.seriesBlock}>
                      <p className={styles.hint}>{series.name}</p>
                      <ul className={styles.cardGrid}>
                        {ownedInSeries.flatMap((card) => {
                          const infected = card.infectedCards ?? [];
                          const cleanQty = card.cleanQty ?? card.qty;
                          const cleanListed =
                            card.cleanListedQty ?? card.listedQty;
                          const rows: Array<{
                            key: string;
                            infectedCardId?: string;
                            qty: number;
                            listed: number;
                          }> = [];
                          if (cleanQty > 0 || infected.length === 0) {
                            rows.push({
                              key: card.cardId,
                              qty: cleanQty,
                              listed: cleanListed,
                            });
                          }
                          for (const item of infected) {
                            rows.push({
                              key: item.id,
                              infectedCardId: item.id,
                              qty: item.qty,
                              listed: item.listed ? item.qty : 0,
                            });
                          }
                          return rows.map((row) => (
                            <li
                              key={row.key}
                              data-testid={
                                row.infectedCardId
                                  ? "inventory-infected-card"
                                  : "inventory-card"
                              }
                            >
                              <button
                                type="button"
                                className={styles.cardTileButton}
                                onClick={() =>
                                  onOpen({
                                    kind: "card",
                                    id: card.cardId,
                                    ...(row.infectedCardId
                                      ? { infectedCardId: row.infectedCardId }
                                      : {}),
                                  })
                                }
                              >
                                <img src={card.imagePath} alt={card.name} />
                                <strong>
                                  {row.infectedCardId
                                    ? `${formatMoney(row.qty)} ${card.name} infected`
                                    : card.name}
                                </strong>
                                <span>
                                  {`×${formatMoney(row.qty)}${row.listed ? ` · listed ${formatMoney(row.listed)}` : ""}`}
                                </span>
                                {row.infectedCardId ? (
                                  <span className={styles.infectedBadge}>
                                    Infected
                                  </span>
                                ) : null}
                                {card.locked ? (
                                  <span className={styles.lockedBadge}>
                                    Locked
                                  </span>
                                ) : null}
                              </button>
                            </li>
                          ));
                        })}
                      </ul>
                    </div>
                  );
                })
              )}
            </>
          ) : (
            <p className={styles.empty}>Cards are unavailable.</p>
          )}
          {(cards?.ultraCards ?? []).filter((card) =>
            !q ? true : card.name.toLowerCase().includes(q),
          ).length > 0 ? (
            <div className={styles.seriesBlock}>
              <p className={styles.hint}>Ultra Rare · no set prize</p>
              <ul className={styles.cardGrid}>
                {(cards?.ultraCards ?? [])
                  .filter((card) =>
                    !q ? true : card.name.toLowerCase().includes(q),
                  )
                  .map((card) => (
                    <li key={card.cardId} data-testid="inventory-card">
                      <button
                        type="button"
                        className={styles.cardTileButton}
                        onClick={() =>
                          onOpen({ kind: "card", id: card.cardId })
                        }
                      >
                        <img src={card.imagePath} alt={card.name} />
                        <strong>{card.name}</strong>
                        <span>×{formatMoney(card.qty)}</span>
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          ) : null}
        </section>
      ) : null}
      {kind === "all" || kind === "packs" ? (
        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Packs</h2>
          {(cards?.packs ?? []).length === 0 ? (
            <p className={styles.empty}>No packs in inventory.</p>
          ) : (
            <ul className={styles.list}>
              {(cards?.packs ?? [])
                .filter((pack) =>
                  !q ? true : pack.name.toLowerCase().includes(q),
                )
                .map((pack) => (
                  <li key={pack.id}>
                    <button
                      type="button"
                      className={styles.rowButton}
                      onClick={() => onOpen({ kind: "pack", id: pack.id })}
                    >
                      <PackArt kind={pack.kind} size="row" />
                      <div className={styles.rowInfo}>
                        <p className={styles.rowTitle}>{pack.name}</p>
                        <p className={styles.rowMeta}>
                          {pack.listed ? "Listed" : "Held"}
                          {pack.infected ? " · Infected" : ""}
                          {pack.locked ? " · Locked" : ""}
                        </p>
                      </div>
                    </button>
                  </li>
                ))}
            </ul>
          )}
        </section>
      ) : null}
      {kind === "all" || kind === "parts" ? (
        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Server parts</h2>
          {(cards?.components ?? []).length === 0 ? (
            <p className={styles.empty}>No server parts in inventory.</p>
          ) : (
            <ul className={styles.list}>
              {(cards?.components ?? [])
                .filter((item) =>
                  !q ? true : item.name.toLowerCase().includes(q),
                )
                .map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={styles.rowButton}
                      onClick={() =>
                        onOpen({ kind: "component", id: item.id })
                      }
                    >
                      <ServerPart
                        kind={item.kind}
                        level={item.level}
                        size="row"
                      />
                      <div className={styles.rowInfo}>
                        <p className={styles.rowTitle}>{item.name}</p>
                        <p className={styles.rowMeta}>
                          {item.listed ? "Listed" : "Held"}
                          {item.infected ? " · Infected" : ""}
                          {item.locked ? " · Locked" : ""}
                        </p>
                      </div>
                    </button>
                  </li>
                ))}
            </ul>
          )}
        </section>
      ) : null}
      {kind === "all" || kind === "specials" ? (
        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Special items</h2>
          {(cards?.specials ?? []).length === 0 ? (
            <p className={styles.empty}>No special items in inventory.</p>
          ) : (
            <ul className={styles.list}>
              {(cards?.specials ?? [])
                .filter((item) =>
                  !q ? true : item.name.toLowerCase().includes(q),
                )
                .map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={styles.rowButton}
                      onClick={() => onOpen({ kind: "special", id: item.id })}
                    >
                      <VanitySpecialModel
                        assetPath={item.assetPath}
                        previewPath={item.previewPath}
                        media={item.media}
                        size="row"
                      />
                      <div className={styles.rowInfo}>
                        <p className={styles.rowTitle}>{item.name}</p>
                        <p className={styles.rowMeta}>
                          {item.listed ? "Listed" : "Held"}
                          {item.infected ? " · Infected" : ""}
                          {item.locked ? " · Locked" : ""}
                        </p>
                      </div>
                    </button>
                  </li>
                ))}
            </ul>
          )}
        </section>
      ) : null}
    </>
  );
}

function ItemLockControls({
  locked,
  busy,
  lockKey,
  onToggle,
}: {
  locked: boolean;
  busy: string | null;
  lockKey: string;
  onToggle: () => void;
}) {
  return (
    <div className={styles.lockBlock}>
      <p className={styles.hint}>
        {locked
          ? "This item is locked. It cannot be sold, used, or sent until you unlock it."
          : "Lock this item to keep it from being sold, used, or sent."}
      </p>
      <button
        type="button"
        className={locked ? styles.primary : styles.secondary}
        disabled={busy !== null}
        data-testid={locked ? "bbm-unlock-item" : "bbm-lock-item"}
        onClick={onToggle}
      >
        <BusyLabel
          busy={busy === lockKey}
          idle={locked ? "Unlock" : "Lock"}
          pending={locked ? "Unlocking..." : "Locking..."}
        />
      </button>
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

function subjectKindLabel(kind: MarketPacketOption["subjectKind"]): string {
  if (kind === "player") return "Player";
  if (kind === "npc") return "Person";
  if (kind === "company") return "Company";
  if (kind === "state") return "Nation";
  return kind;
}

function findAlbumCard(
  cards: AmarketStatusResponse | null,
  cardId: string,
): {
  cardId: string;
  name: string;
  imagePath: string;
  seriesName: string;
  rarity: string;
  qty: number;
  listedQty: number;
  availableQty: number;
  owned: boolean;
  infectedQty?: number;
  cleanQty?: number;
  cleanListedQty?: number;
  cleanAvailableQty?: number;
  infectedCards?: AmarketInfectedCardView[];
  locked?: boolean;
} | null {
  for (const series of cards?.series ?? []) {
    const card = series.cards.find((row) => row.cardId === cardId);
    if (card) {
      return {
        ...card,
        seriesName: series.name,
        rarity: series.rarity,
      };
    }
  }
  const ultra = cards?.ultraCards?.find((row) => row.cardId === cardId);
  if (ultra) {
    return {
      ...ultra,
      seriesName: "Ultra Rare",
      rarity: "ultra",
      owned: true,
      cleanQty: ultra.qty,
      cleanListedQty: ultra.listedQty,
      cleanAvailableQty: ultra.availableQty,
    };
  }
  return null;
}

export function BbmItemDetail({
  target,
  packets,
  listings,
  viruses,
  cards,
  feeRate,
  busy,
  onReload,
  onError,
  setBusy,
  onPackOpened,
  onOpen,
}: {
  target: BbmDetailTarget;
  packets: MarketPacketOption[];
  listings: MarketListing[];
  viruses: VirusItemView[];
  cards: AmarketStatusResponse | null;
  feeRate: number;
  busy: string | null;
  onReload: () => Promise<void>;
  onError: (message: string) => void;
  setBusy: (value: string | null) => void;
  onPackOpened?: (
    opened: AmarketOpenPackResponse,
    kind: AmarketPackKind,
  ) => void;
  onOpen?: (target: BbmDetailTarget) => void;
}) {
  const [editableQty, setQty] = useState(1);
  const [pricePerUnit, setPricePerUnit] = useState("130");
  const [sellToPlayers, setSellToPlayers] = useState(false);
  const [cardQty, setCardQty] = useState("1");
  const [cardPrice, setCardPrice] = useState("");
  const [virusPrice, setVirusPrice] = useState("");
  const [priceError, setPriceError] = useState(false);
  const [objectPrice, setObjectPrice] = useState("");
  const [cardViewer, setCardViewer] = useState(false);

  const dataGroup =
    target.kind === "data"
      ? findInventoryDataGroup(
          packets,
          target.subjectKind,
          target.subjectId,
          target.packetId,
        )
      : null;
  const virus =
    target.kind === "virus"
      ? (viruses.find((row) => row.id === target.id) ?? null)
      : null;
  const albumCard =
    target.kind === "card" ? findAlbumCard(cards, target.id) : null;
  const pack =
    target.kind === "pack"
      ? ((cards?.packs ?? []).find((row) => row.id === target.id) ?? null)
      : null;
  const component =
    target.kind === "component"
      ? ((cards?.components ?? []).find((row) => row.id === target.id) ??
        null)
      : null;
  const special =
    target.kind === "special"
      ? ((cards?.specials ?? []).find((row) => row.id === target.id) ?? null)
      : null;
  const selectedInfectedCardId =
    target.kind === "card" ? target.infectedCardId : undefined;
  const selectedInfectedCard = selectedInfectedCardId
    ? albumCard?.infectedCards?.find(
        (item) => item.id === selectedInfectedCardId,
      )
    : undefined;
  const card =
    albumCard && selectedInfectedCardId
      ? selectedInfectedCard
        ? {
            ...albumCard,
            qty: selectedInfectedCard.qty,
            listedQty: selectedInfectedCard.listed
              ? selectedInfectedCard.qty
              : 0,
            availableQty: selectedInfectedCard.listed
              ? 0
              : selectedInfectedCard.qty,
          }
        : null
      : albumCard
        ? {
            ...albumCard,
            qty: albumCard.cleanQty ?? albumCard.qty,
            listedQty: albumCard.cleanListedQty ?? albumCard.listedQty,
            availableQty:
              albumCard.cleanAvailableQty ?? albumCard.availableQty,
          }
        : null;
  const dataListings =
    dataGroup == null
      ? []
      : listings.filter(
          (row) =>
            row.mine &&
            row.subjectKind === dataGroup.subjectKind &&
            row.subjectId === dataGroup.subjectId,
        );
  const cardListings =
    card == null
      ? []
      : (cards?.listings ?? []).filter(
          (row) =>
            row.mine &&
            row.listingKind !== "virus" &&
            row.cardId === card.cardId &&
            (selectedInfectedCardId
              ? row.id === selectedInfectedCard?.listingId
              : !row.hasVirus),
        );
  const virusListing =
    virus == null
      ? null
      : ((cards?.listings ?? []).find(
          (row) =>
            row.mine && row.listingKind === "virus" && row.id === virus.id,
        ) ?? null);

  const maxQty = dataGroup?.availableQty ?? 1;
  const wholeInfectedData = target.kind === "data" && Boolean(dataGroup?.infected);
  const qty = wholeInfectedData ? maxQty : editableQty;
  const canSellData =
    dataGroup != null && dataGroup.availableQty > 0 && !dataGroup.locked;
  const perUnitParsed = parseGroupedInteger(pricePerUnit);
  const perUnitOk = isValidMarketListingPrice(perUnitParsed);
  const totalPriceError = `Total price must be a whole number of ${formatMoney(MARKET_LISTING_MIN_PRICE)} or more`;
  const listTotal = perUnitOk ? perUnitParsed * qty : 0;
  const feePct = Math.round((feeRate ?? BIG_BLACK_MARKET_FEE_RATE) * 100);

  useEffect(() => {
    setQty(1);
    setPricePerUnit("130");
    setSellToPlayers(false);
    setCardQty("1");
    setCardPrice("");
    setVirusPrice("");
    setPriceError(false);
  }, [
    target.kind,
    target.kind === "data" ? target.subjectKind : "",
    target.kind === "data"
      ? target.subjectId
      : target.kind === "binder"
        ? "binder"
        : target.id,
    target.kind === "data" ? (target.packetId ?? "") : "",
  ]);

  const availableQty = dataGroup?.availableQty ?? 0;
  useEffect(() => {
    if (!canSellData) return;
    setQty((prev) => {
      if (prev < 1) return 1;
      if (prev > availableQty) return availableQty;
      return prev;
    });
  }, [availableQty, canSellData]);

  async function run(key: string, action: () => Promise<void>) {
    setBusy(key);
    try {
      await action();
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(null);
    }
  }

  if (target.kind === "binder") {
    if (!cards) {
      return (
        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Binder</h2>
          <p className={styles.empty}>Cards are unavailable.</p>
        </section>
      );
    }
    return (
      <section className={styles.panel} data-testid="bbm-binder">
        <h2 className={styles.panelTitle}>Binder</h2>
        <p className={styles.hint}>
          Each series shows the cards you own and the cards still missing.
          Missing cards show the name and a blurred preview. This Binder
          cannot be sold, traded, or discarded.
        </p>
        {cards.series.map((series) => {
          const missing = series.totalCards - series.ownedUnique;
          return (
            <div key={series.seriesId} className={styles.seriesBlock}>
              <p className={styles.hint}>
                {series.name} · {series.ownedUnique}/{series.totalCards}
                {missing > 0
                  ? ` · ${missing} missing`
                  : " · complete"}
                {` · prize ${formatMoney(series.prize)}`}
                {series.timesCompleted > 0
                  ? ` · completed ${series.timesCompleted}`
                  : ""}
              </p>
              <ul className={styles.cardGrid}>
                {series.cards.flatMap((card) => {
                  if (!card.owned) {
                    return [
                      <li
                        key={card.cardId}
                        data-testid="binder-missing-card"
                      >
                        <button
                          type="button"
                          className={`${styles.cardTileButton} ${styles.cardTileBlurred}`}
                          onClick={() =>
                            onOpen?.({
                              kind: "card",
                              id: card.cardId,
                              fromBinder: true,
                            })
                          }
                        >
                          <img src={card.imagePath} alt={card.name} />
                          <strong>{card.name}</strong>
                          <span>Missing</span>
                        </button>
                      </li>,
                    ];
                  }
                  const infected = card.infectedCards ?? [];
                  const cleanQty = card.cleanQty ?? card.qty;
                  const cleanListed = card.cleanListedQty ?? card.listedQty;
                  const rows: Array<{
                    key: string;
                    infectedCardId?: string;
                    qty: number;
                    listed: number;
                  }> = [];
                  if (cleanQty > 0 || infected.length === 0) {
                    rows.push({
                      key: card.cardId,
                      qty: cleanQty,
                      listed: cleanListed,
                    });
                  }
                  for (const item of infected) {
                    rows.push({
                      key: item.id,
                      infectedCardId: item.id,
                      qty: item.qty,
                      listed: item.listed ? item.qty : 0,
                    });
                  }
                  return rows.map((row) => (
                    <li
                      key={row.key}
                      data-testid={
                        row.infectedCardId
                          ? "binder-infected-card"
                          : "binder-owned-card"
                      }
                    >
                      <button
                        type="button"
                        className={styles.cardTileButton}
                        onClick={() =>
                          onOpen?.({
                            kind: "card",
                            id: card.cardId,
                            fromBinder: true,
                            ...(row.infectedCardId
                              ? { infectedCardId: row.infectedCardId }
                              : {}),
                          })
                        }
                      >
                        <img src={card.imagePath} alt={card.name} />
                        <strong>
                          {row.infectedCardId
                            ? `${formatMoney(row.qty)} ${card.name} infected`
                            : card.name}
                        </strong>
                        <span>
                          {`×${formatMoney(row.qty)}${row.listed ? ` · listed ${formatMoney(row.listed)}` : ""}`}
                        </span>
                        {row.infectedCardId ? (
                          <span className={styles.infectedBadge}>Infected</span>
                        ) : null}
                        {card.locked ? (
                          <span className={styles.lockedBadge}>Locked</span>
                        ) : null}
                      </button>
                    </li>
                  ));
                })}
              </ul>
            </div>
          );
        })}
      </section>
    );
  }

  if (target.kind === "data") {
    if (!dataGroup) {
      return (
        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Data</h2>
          <p className={styles.empty}>This data is no longer in inventory.</p>
        </section>
      );
    }
    const listedBlock =
      dataGroup.listedQty > 0 ? (
        <>
          <p className={styles.hint}>
            {dataGroup.locked
              ? "This data is listed on BigBlackMarket."
              : canSellData
                ? `${formatMoney(dataGroup.listedQty)} of this data is listed on BigBlackMarket. Cancel a listing to sell that part or use it.`
                : "This data is listed on BigBlackMarket. Cancel the listing to sell it or use it."}
          </p>
          {dataListings.map((dataListing) => (
            <div key={dataListing.id}>
              <p className={styles.meta}>
                Listed for {formatMoney(dataListing.price)} ·{" "}
                {formatMoney(dataListing.dataQty)} data
              </p>
              {dataListing.mine && dataListing.hasVirus !== undefined ? (
                <CardVirusStatus hasVirus={dataListing.hasVirus} />
              ) : null}
              <button
                type="button"
                className={styles.secondary}
                disabled={busy !== null}
                onClick={() => {
                  void run(`cancel-data:${dataListing.id}`, async () => {
                    await cancelMarketListing(dataListing.id);
                  });
                }}
              >
                <BusyLabel
                  busy={busy === `cancel-data:${dataListing.id}`}
                  idle="Cancel listing"
                  pending="Cancelling..."
                />
              </button>
            </div>
          ))}
        </>
      ) : null;
    return (
      <section className={styles.panel}>
        <div className={styles.detailHero}>
          <DataDossier kind={dataGroup.subjectKind} size="detail" />
          <div>
            <h2 className={styles.panelTitle}>
              <SubjectName
                label={dataGroup.subjectLabel}
                kind={dataGroup.subjectKind}
              />
            </h2>
            <p className={styles.meta}>
              {formatMoney(dataGroup.qty)} data · {subjectKindLabel(dataGroup.subjectKind)}
            </p>
            {dataGroup.infected ? (
              <p className={styles.infectedNotice}>
                Infected group. Only you can see this mark. Other players will
                not see it.
              </p>
            ) : null}
            {dataGroup.locked ? (
              <p className={styles.lockedNotice}>Locked</p>
            ) : null}
            {(dataGroup.camouflagingQty ?? 0) > 0 ? (
              <p className={styles.meta}>
                {formatMoney(dataGroup.camouflagingQty ?? 0)} data camouflaging. This data cannot
                be sold until camouflage finishes.
              </p>
            ) : null}
            {dataGroup.listedQty > 0 ? (
              <p className={styles.meta}>
                {dataGroup.locked
                  ? `${formatMoney(dataGroup.listedQty)} listed`
                  : `${formatMoney(dataGroup.availableQty)} free to sell · ${formatMoney(dataGroup.listedQty)} listed`}
              </p>
            ) : null}
          </div>
        </div>
        <ItemLockControls
          locked={Boolean(dataGroup.locked)}
          busy={busy}
          lockKey="lock-data"
          onToggle={() => {
            void run("lock-data", async () => {
              await setInventoryLock({
                kind: "data",
                subjectKind: dataGroup.subjectKind,
                subjectId: dataGroup.subjectId,
                packetId: dataGroup.packetId,
                locked: !dataGroup.locked,
              });
            });
          }}
        />
        {dataGroup.locked ? (
          listedBlock
        ) : canSellData ? (
          <>
            <p className={styles.hint}>
              {sellToPlayers
                ? `List ${formatMoney(qty)} of your ${formatMoney(maxQty)} data on ${dataGroup.subjectLabel}.`
                : `Sell now for ${formatMoney(NPC_DATA_SALE_PRICE_PER_UNIT)} per data.`}
            </p>
            <div className={styles.switchRow}>
              <div className={styles.switchCopy}>
                <p className={styles.switchTitle}>Sell to players</p>
                <p className={styles.switchHint}>
                  {`List for players at a price per data. Buyer and seller each pay a ${feePct} percent fee. Data stays on Disk until someone buys. The listing lasts ${MARKET_LISTING_TTL_DAYS} days.`}
                </p>
              </div>
              <SellSwitch
                on={sellToPlayers}
                disabled={busy !== null}
                label="Sell to players"
                onToggle={() => setSellToPlayers((value) => !value)}
              />
            </div>
            <div className={styles.label}>
              <span id="bbm-detail-qty-label">
                How many data · {formatMoney(qty)} of {formatMoney(maxQty)}
              </span>
              <div className={styles.qtyRow}>
                <input
                  className={styles.range}
                  type="range"
                  min={1}
                  max={maxQty}
                  step={1}
                  value={Math.min(qty, maxQty)}
                  disabled={busy !== null || wholeInfectedData}
                  aria-labelledby="bbm-detail-qty-label"
                  onChange={(e) => setQty(Number(e.target.value))}
                />
                <input
                  className={styles.qtyInput}
                  type="number"
                  min={1}
                  max={maxQty}
                  step={1}
                  value={qty}
                  disabled={busy !== null || wholeInfectedData}
                  aria-label="How many data"
                  onChange={(e) => {
                    const next = Number(e.target.value);
                    if (!Number.isFinite(next)) return;
                    setQty(Math.floor(next));
                  }}
                />
              </div>
            </div>
            {sellToPlayers ? (
              <>
                <label className={styles.label}>
                  Price per data
                  <input
                    className={styles.input}
                    type="number"
                    min={MARKET_LISTING_MIN_PRICE}
                    step={1}
                    value={pricePerUnit}
                    disabled={busy !== null}
                    onChange={(e) => setPricePerUnit(e.target.value)}
                  />
                </label>
                {perUnitOk ? (
                  <p className={styles.meta}>
                    Listing total {formatMoney(listTotal)}. Buyer and seller
                    each pay a {feePct} percent fee when it sells.
                  </p>
                ) : (
                  <p className={styles.error} role="alert">
                    {`Price per data must be a whole number of ${MARKET_LISTING_MIN_PRICE} or more.`}
                  </p>
                )}
                <button
                  type="button"
                  className={styles.primary}
                  disabled={
                    busy !== null ||
                    qty < 1 ||
                    qty > maxQty ||
                    !perUnitOk
                  }
                  onClick={() => {
                    const sellQty = Math.floor(qty);
                    if (
                      !Number.isInteger(sellQty) ||
                      sellQty < 1 ||
                      sellQty > maxQty
                    ) {
                      onError(
                        `Choose how many data to sell (1 to ${formatMoney(maxQty)})`,
                      );
                      return;
                    }
                    if (!perUnitOk) {
                      onError(
                        `Price per data must be a whole number of ${MARKET_LISTING_MIN_PRICE} or more`,
                      );
                      return;
                    }
                    void run("list-data", async () => {
                      await createMarketListing(
                        dataGroup.packetId
                          ? {
                              packetId: dataGroup.packetId,
                              qty: sellQty,
                              price: perUnitParsed * sellQty,
                            }
                          : {
                              subjectKind: dataGroup.subjectKind,
                              subjectId: dataGroup.subjectId,
                              qty: sellQty,
                              price: perUnitParsed * sellQty,
                            },
                      );
                    });
                  }}
                >
                  <BusyLabel
                    busy={busy === "list-data"}
                    idle={`List for players · ${formatMoney(listTotal)}`}
                    pending="Listing..."
                  />
                </button>
              </>
            ) : (
              <>
                <p className={styles.meta}>
                  You get {formatMoney(npcSalePrice(Math.max(0, qty)))}.
                </p>
                <button
                  type="button"
                  className={styles.primary}
                  disabled={busy !== null || qty < 1 || qty > maxQty}
                  onClick={() => {
                    const sellQty = Math.floor(qty);
                    if (
                      !Number.isInteger(sellQty) ||
                      sellQty < 1 ||
                      sellQty > maxQty
                    ) {
                      onError(
                        `Choose how many data to sell (1 to ${formatMoney(maxQty)})`,
                      );
                      return;
                    }
                    void run("sell-data", async () => {
                      await sellPacketNpc(
                        dataGroup.packetId
                          ? { packetId: dataGroup.packetId, qty: sellQty }
                          : {
                              subjectKind: dataGroup.subjectKind,
                              subjectId: dataGroup.subjectId,
                              qty: sellQty,
                            },
                      );
                    });
                  }}
                >
                  <BusyLabel
                    busy={busy === "sell-data"}
                    idle={`Sell now · ${formatMoney(npcSalePrice(Math.max(0, qty)))}`}
                    pending="Selling..."
                  />
                </button>
              </>
            )}
            {listedBlock}
          </>
        ) : dataGroup.listedQty > 0 ? (
          listedBlock
        ) : (
          <p className={styles.hint}>This data cannot be sold.</p>
        )}
      </section>
    );
  }

  if (target.kind === "card") {
    if (!card) {
      return (
        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Card</h2>
          <p className={styles.empty}>
            This card is no longer in your inventory.
          </p>
        </section>
      );
    }
    const available = card.availableQty;
    return (
      <section
        className={`${styles.panel}${card.rarity === "ultra" ? ` ${styles.ultraCardStage}` : ""}`}
      >
        {cardViewer && card.owned ? (
          <AmarketCard3D
            name={card.name}
            imagePath={card.imagePath}
            rarity={card.rarity}
            onClose={() => setCardViewer(false)}
          />
        ) : null}
        <div
          className={`${styles.detailCard}${card.owned ? "" : ` ${styles.detailCardBlurred}`}`}
        >
          {card.owned ? (
            card.rarity === "ultra" ? (
              <div className={styles.ultraCardBurst}>
                <AmarketCardTilt
                  name={card.name}
                  imagePath={card.imagePath}
                  rarity={card.rarity}
                  fill
                  className={styles.detailCardTilt}
                />
              </div>
            ) : (
              <AmarketCardTilt
                name={card.name}
                imagePath={card.imagePath}
                rarity={card.rarity}
                fill
                className={styles.detailCardTilt}
              />
            )
          ) : (
            <img src={card.imagePath} alt={card.name} />
          )}
          <h2 className={styles.panelTitle}>
            {card.owned
              ? selectedInfectedCardId
                ? `${card.name} infected`
                : card.name
              : card.name}
          </h2>
          <p className={styles.meta}>
            {card.seriesName} · {card.rarity}
          </p>
          <p className={styles.meta}>
            {card.owned
              ? card.locked
                ? `${formatMoney(card.qty)} held${
                    card.listedQty ? ` · ${formatMoney(card.listedQty)} listed` : ""
                  }`
                : `${formatMoney(card.qty)} held · ${formatMoney(available)} free to sell${
                    card.listedQty ? ` · ${formatMoney(card.listedQty)} listed` : ""
                  }`
              : "Missing"}
          </p>
          {card.owned && selectedInfectedCard ? (
            <p className={styles.infectedNotice}>
              Infected card. This card is sold on its own. Only you can see this
              mark. Other players will not see it.
            </p>
          ) : null}
          {card.owned && card.locked ? (
            <p className={styles.lockedNotice}>Locked</p>
          ) : null}
          {card.owned ? (
            <button
              type="button"
              className={styles.secondary}
              data-testid="bbm-view-card-3d"
              onClick={() => setCardViewer(true)}
            >
              View card
            </button>
          ) : null}
        </div>
        {!card.owned ? (
          <p className={styles.hint}>
            You do not own this card yet. The preview is blurred. It cannot be
            sold.
          </p>
        ) : (
          <>
            <ItemLockControls
              locked={Boolean(card.locked)}
              busy={busy}
              lockKey="lock-card"
              onToggle={() => {
                void run("lock-card", async () => {
                  await setInventoryLock({
                    kind: "card",
                    cardId: card.cardId,
                    locked: !card.locked,
                  });
                });
              }}
            />
            {cardListings.length > 0 ? (
              <ul className={styles.list}>
                {cardListings.map((listing) => (
                  <li key={listing.id} className={styles.row}>
                    <div className={styles.rowInfo}>
                      <p className={styles.rowTitle}>
                        Listed · ×{formatMoney(listing.qty)}
                      </p>
                      <p className={styles.rowMeta}>
                        {formatMoney(listing.price)}
                      </p>
                      {listing.mine && listing.hasVirus !== undefined ? (
                        <CardVirusStatus hasVirus={listing.hasVirus} />
                      ) : null}
                    </div>
                    <button
                      type="button"
                      className={styles.secondary}
                      disabled={busy !== null}
                      onClick={() =>
                        void run(`cancel-card:${listing.id}`, async () => {
                          await cancelAmarketListing(listing.id);
                        })
                      }
                    >
                      <BusyLabel
                        busy={busy === `cancel-card:${listing.id}`}
                        idle="Cancel"
                        pending="Cancelling..."
                      />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            {card.locked ? null : available > 0 ? (
              <>
                <label className={styles.label}>
                  Quantity
                  <input
                    className={styles.input}
                    type="number"
                    min={1}
                    max={available}
                    step={1}
                    value={selectedInfectedCardId ? "1" : cardQty}
                    disabled={busy !== null || Boolean(selectedInfectedCardId)}
                    onChange={(e) => setCardQty(e.target.value)}
                  />
                </label>
                <label className={styles.label}>
                  Total price
                  <input
                    className={styles.input}
                    type="number"
                    min={MARKET_LISTING_MIN_PRICE}
                    step={1}
                    value={cardPrice}
                    disabled={busy !== null}
                    onChange={(e) => {
                      setCardPrice(e.target.value);
                      setPriceError(false);
                    }}
                  />
                </label>
                {priceError ? (
                  <p className={styles.error} role="alert">
                    {totalPriceError}
                  </p>
                ) : null}
                <button
                  type="button"
                  className={styles.primary}
                  disabled={busy !== null}
                  onClick={() => {
                    const sellQty = selectedInfectedCardId
                      ? 1
                      : parseGroupedInteger(cardQty);
                    const price = parseGroupedInteger(cardPrice);
                    if (
                      !Number.isInteger(sellQty) ||
                      sellQty < 1 ||
                      sellQty > available
                    ) {
                      onError(
                        `Choose how many cards to list (1 to ${available})`,
                      );
                      return;
                    }
                    if (!isValidMarketListingPrice(price)) {
                      setPriceError(true);
                      return;
                    }
                    void run("list-card", async () => {
                      await createAmarketListing({
                        cardId: card.cardId,
                        qty: sellQty,
                        price,
                        ...(selectedInfectedCardId
                          ? { infectedCardId: selectedInfectedCardId }
                          : {}),
                      });
                    });
                  }}
                >
                  <BusyLabel
                    busy={busy === "list-card"}
                    idle="List card"
                    pending="Listing..."
                  />
                </button>
              </>
            ) : card.locked ? null : (
              <p className={styles.hint}>
                Every copy of this card is listed. Cancel a listing to sell a
                copy again.
              </p>
            )}
          </>
        )}
      </section>
    );
  }

  if (
    target.kind === "pack" ||
    target.kind === "component" ||
    target.kind === "special"
  ) {
    const item =
      target.kind === "pack"
        ? pack
        : target.kind === "component"
          ? component
          : special;
    if (!item) {
      return (
        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>
            {target.kind === "pack"
              ? "Pack"
              : target.kind === "component"
                ? "Server part"
                : "Special item"}
          </h2>
          <p className={styles.empty}>This item is no longer in inventory.</p>
        </section>
      );
    }
    const listing = (cards?.objectListings ?? []).find(
      (row) => row.objectId === item.id && row.mine,
    );
    return (
      <section className={styles.panel}>
        <div className={styles.detailHero}>
          {target.kind === "pack" && pack ? (
            <PackArt kind={pack.kind} size="detail" />
          ) : null}
          {target.kind === "component" && component ? (
            <ServerPart
              kind={component.kind}
              level={component.level}
              size="detail"
            />
          ) : null}
          {target.kind === "special" && special ? (
            <VanitySpecialModel
              assetPath={special.assetPath}
              previewPath={special.previewPath}
              media={special.media}
              size="detail"
            />
          ) : null}
          <div>
            <h2 className={styles.panelTitle}>{item.name}</h2>
            <p className={styles.meta}>
              {item.listed ? "Listed on BigBlackMarket" : "Held"}
              {item.infected ? " · Infected" : ""}
            </p>
            {item.locked ? <p className={styles.lockedNotice}>Locked</p> : null}
          </div>
        </div>
        <ItemLockControls
          locked={item.locked}
          busy={busy}
          lockKey={`lock-${target.kind}`}
          onToggle={() => {
            void run(`lock-${target.kind}`, async () => {
              await setInventoryLock(
                target.kind === "pack"
                  ? { kind: "pack", packId: item.id, locked: !item.locked }
                  : target.kind === "component"
                    ? {
                        kind: "component",
                        componentId: item.id,
                        locked: !item.locked,
                      }
                    : {
                        kind: "special",
                        specialId: item.id,
                        locked: !item.locked,
                      },
              );
            });
          }}
        />
        {target.kind === "pack" && pack && !item.listed && !item.locked ? (
          <button
            type="button"
            className={styles.primary}
            disabled={busy !== null}
            onClick={() =>
              void run("open-pack", async () => {
                const opened = await openAmarketPack(pack.id);
                onPackOpened?.(opened, pack.kind);
              })
            }
          >
            <BusyLabel
              busy={busy === "open-pack"}
              idle="Open pack"
              pending="Opening..."
            />
          </button>
        ) : null}
        {listing ? (
          <button
            type="button"
            className={styles.secondary}
            disabled={busy !== null}
            onClick={() =>
              void run(`cancel-object:${listing.id}`, async () => {
                await cancelObjectListing(listing.id);
              })
            }
          >
            Cancel listing
          </button>
        ) : item.locked ? null : (
          <>
            <label className={styles.label}>
              Total price
              <input
                className={styles.input}
                type="number"
                min={MARKET_LISTING_MIN_PRICE}
                step={1}
                value={objectPrice}
                disabled={busy !== null}
                onChange={(e) => setObjectPrice(e.target.value)}
              />
            </label>
            <button
              type="button"
              className={styles.primary}
              disabled={busy !== null}
              onClick={() => {
                const price = parseGroupedInteger(objectPrice);
                if (!isValidMarketListingPrice(price)) {
                  onError("Price must be a whole number of 1 or more");
                  return;
                }
                void run("list-object", async () => {
                  await createObjectListing({
                    objectKind:
                      target.kind === "pack" ||
                      target.kind === "component" ||
                      target.kind === "special"
                        ? target.kind
                        : "pack",
                    objectId: item.id,
                    price,
                  });
                });
              }}
            >
              List on BigBlackMarket
            </button>
          </>
        )}
      </section>
    );
  }

  if (!virus) {
    return (
      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Virus</h2>
        <p className={styles.empty}>This virus is no longer in inventory.</p>
      </section>
    );
  }

  const canListVirus = virus.status === "ready" && !virus.camouflaged;
  const camouflaged = virus.camouflaged;
  return (
    <section className={styles.panel}>
      <div className={styles.detailHero}>
        {camouflaged ? (
          <CamouflagedVirusIcon />
        ) : (
          <VirusUsb virusType={virus.virusType} size="detail" />
        )}
        <div>
          <h2 className={styles.panelTitle}>
            {virus.youAreCreator || !virus.camouflaged
              ? virus.name
              : "Camouflaged item"}
          </h2>
          <p className={styles.meta}>
            {virusStatusLabel(virus.status)}
            {camouflaged && virus.status !== "camouflaged"
              ? " · camouflaged"
              : ""}
          </p>
          {virus.locked ? <p className={styles.lockedNotice}>Locked</p> : null}
        </div>
      </div>
      <ItemLockControls
        locked={Boolean(virus.locked)}
        busy={busy}
        lockKey="lock-virus"
        onToggle={() => {
          void run("lock-virus", async () => {
            await setInventoryLock({
              kind: "virus",
              virusId: virus.id,
              locked: !virus.locked,
            });
          });
        }}
      />
      {virus.locked ? (
        virus.status === "listed_market" || virus.status === "listed_amarket" ? (
          <>
            <p className={styles.hint}>
              This virus is listed on BigBlackMarket.
              {virusListing
                ? ` Price ${formatMoney(virusListing.price)}.`
                : ""}
            </p>
            <button
              type="button"
              className={styles.secondary}
              disabled={busy !== null}
              onClick={() =>
                void run(`cancel-virus:${virus.id}`, async () => {
                  await cancelAmarketListing(virus.id);
                })
              }
            >
              <BusyLabel
                busy={busy === `cancel-virus:${virus.id}`}
                idle="Cancel listing"
                pending="Cancelling..."
              />
            </button>
          </>
        ) : null
      ) : virus.status === "listed_market" || virus.status === "listed_amarket" ? (
        <>
          <p className={styles.hint}>
            This virus is listed on BigBlackMarket.
            {virusListing
              ? ` Price ${formatMoney(virusListing.price)}.`
              : ""}
          </p>
          <button
            type="button"
            className={styles.secondary}
            disabled={busy !== null}
            onClick={() =>
              void run(`cancel-virus:${virus.id}`, async () => {
                await cancelAmarketListing(virus.id);
              })
            }
          >
            <BusyLabel
              busy={busy === `cancel-virus:${virus.id}`}
              idle="Cancel listing"
              pending="Cancelling..."
            />
          </button>
        </>
      ) : canListVirus ? (
        <>
          <p className={styles.hint}>
            Only a ready virus that is not camouflaged can be listed.
          </p>
          <label className={styles.label}>
            Total price
            <input
              className={styles.input}
              type="number"
              min={MARKET_LISTING_MIN_PRICE}
              step={1}
              value={virusPrice}
              disabled={busy !== null}
              onChange={(e) => {
                setVirusPrice(e.target.value);
                setPriceError(false);
              }}
            />
          </label>
          {priceError ? (
            <p className={styles.error} role="alert">
              {totalPriceError}
            </p>
          ) : null}
          <button
            type="button"
            className={styles.primary}
            disabled={busy !== null}
            onClick={() => {
              const price = parseGroupedInteger(virusPrice);
              if (!isValidMarketListingPrice(price)) {
                setPriceError(true);
                return;
              }
              void run("list-virus", async () => {
                await listVirusOnMarket(virus.id, price);
              });
            }}
          >
            <BusyLabel
              busy={busy === "list-virus"}
              idle="List virus"
              pending="Listing..."
            />
          </button>
        </>
      ) : (
        <p className={styles.hint}>
          {camouflaged
            ? "A camouflaged virus cannot be listed. It stays in inventory."
            : "Only a ready virus that is not camouflaged can be listed."}
        </p>
      )}
    </section>
  );
}

function CardBountyFill({
  bounty,
  card,
  busy,
  onFill,
}: {
  bounty: AmarketBountyView;
  card: ReturnType<typeof findAlbumCard>;
  busy: string | null;
  onFill: (infectedCardId?: string) => void;
}) {
  const [choice, setChoice] = useState("");
  const infected = (card?.infectedCards ?? []).filter(
    (item) => !item.listed && item.qty === 1 && bounty.qty === 1,
  );
  const hasInfected = (card?.infectedCards ?? []).length > 0;
  const cleanAvailable = card?.cleanAvailableQty ?? card?.availableQty ?? 0;
  const cleanEnough = cleanAvailable >= bounty.qty;
  const selectedInfected = infected.find((item) => item.id === choice);
  const canFill = hasInfected
    ? Boolean(selectedInfected) || (choice === "clean" && cleanEnough)
    : bounty.viewerOwnedQty >= bounty.qty;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        minWidth: 0,
        ...(hasInfected ? { width: "100%" } : {}),
      }}
    >
      {hasInfected && card ? (
        <select
          className={styles.input}
          style={{ flex: 1, width: "100%", minWidth: 0 }}
          aria-label={`Card to deliver for ${bounty.cardName} bounty`}
          value={choice}
          disabled={busy !== null}
          onChange={(e) => setChoice(e.target.value)}
        >
          <option value="">Choose card</option>
          {cleanEnough ? (
            <option value="clean">
              {card.name} ×{cleanAvailable}
            </option>
          ) : null}
          {infected.map((item, index) => (
            <option key={item.id} value={item.id}>
              1 {card.name} infected
              {infected.length > 1 ? ` (${index + 1})` : ""}
            </option>
          ))}
        </select>
      ) : null}
      <button
        type="button"
        className={styles.primary}
        disabled={busy !== null || !canFill || Boolean(card?.locked)}
        onClick={() => onFill(selectedInfected?.id)}
      >
        Fill
      </button>
    </div>
  );
}

export function BbmBountyExtras({
  cards,
  virusBounties,
  busy,
  onReload,
  onError,
  setBusy,
}: {
  cards: AmarketStatusResponse | null;
  virusBounties: MarketVirusBounty[];
  busy: string | null;
  onReload: () => Promise<void>;
  onError: (message: string) => void;
  setBusy: (value: string | null) => void;
}) {
  const [cardId, setCardId] = useState("");
  const [cardQty, setCardQty] = useState("1");
  const [cardPrice, setCardPrice] = useState("");
  const [virusType, setVirusType] = useState<VirusTypeId>("data_siphon");
  const [virusQty, setVirusQty] = useState("1");
  const [virusPrice, setVirusPrice] = useState("");

  async function run(key: string, action: () => Promise<void>) {
    setBusy(key);
    try {
      await action();
      await onReload();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Request a card</h2>
        <label className={styles.label}>
          Card
          <select
            className={styles.input}
            value={cardId}
            onChange={(e) => setCardId(e.target.value)}
          >
            <option value="">Choose card</option>
            {(cards?.series ?? []).flatMap((series) =>
              series.cards.map((card) => (
                <option key={card.cardId} value={card.cardId}>
                  {card.name}
                </option>
              )),
            )}
          </select>
        </label>
        <label className={styles.label}>
          Quantity
          <input
            className={styles.input}
            value={cardQty}
            onChange={(e) => setCardQty(e.target.value)}
          />
        </label>
        <label className={styles.label}>
          Total price
          <input
            className={styles.input}
            value={cardPrice}
            onChange={(e) => setCardPrice(e.target.value)}
          />
        </label>
        <p className={styles.meta}>
          You lock {formatMoney(bigBlackMarketBuyerTotal(parseGroupedInteger(cardPrice) || 0))}{" "}
          (price plus fee). Fill is all or nothing. Lasts 7 days.
        </p>
        <button
          type="button"
          className={styles.primary}
          disabled={busy !== null || !cardId}
          onClick={() =>
            void run("card-bounty", async () => {
              await createAmarketBounty({
                cardId,
                qty: parseGroupedInteger(cardQty),
                price: parseGroupedInteger(cardPrice),
              });
            })
          }
        >
          Post card bounty
        </button>
      </section>
      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Card bounties</h2>
        {(cards?.bounties ?? []).length === 0 ? (
          <p className={styles.empty}>No card bounties.</p>
        ) : (
          <ul className={styles.list}>
            {(cards?.bounties ?? []).map((bounty) => (
              <li
                key={bounty.id}
                className={styles.row}
                style={{ flexWrap: "wrap" }}
              >
                <div className={styles.rowInfo}>
                  <p className={styles.rowTitle}>
                    {bounty.cardName} · ×{formatMoney(bounty.qty)}
                  </p>
                  <p className={styles.rowMeta}>
                    <PlayerName nick={bounty.posterNick} /> ·{" "}
                    {formatMoney(bounty.price)} · you own {formatMoney(bounty.viewerOwnedQty)}
                  </p>
                </div>
                {bounty.mine ? (
                  <button
                    type="button"
                    className={styles.secondary}
                    disabled={busy !== null}
                    onClick={() =>
                      void run(`cancel-card-bounty:${bounty.id}`, async () => {
                        await cancelAmarketBounty(bounty.id);
                      })
                    }
                  >
                    Cancel
                  </button>
                ) : (
                  <CardBountyFill
                    bounty={bounty}
                    card={findAlbumCard(cards, bounty.cardId)}
                    busy={busy}
                    onFill={(infectedCardId) =>
                      void run(`fill-card-bounty:${bounty.id}`, async () => {
                        await fillAmarketBounty(bounty.id, infectedCardId);
                      })
                    }
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Request a virus</h2>
        <label className={styles.label}>
          Virus type
          <select
            className={styles.input}
            value={virusType}
            onChange={(e) => setVirusType(e.target.value as VirusTypeId)}
          >
            {VIRUS_TYPE_IDS.map((id) => (
              <option key={id} value={id}>
                {VIRUS_TYPE_NAMES[id]}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.label}>
          Quantity
          <input
            className={styles.input}
            value={virusQty}
            onChange={(e) => setVirusQty(e.target.value)}
          />
        </label>
        <label className={styles.label}>
          Total price
          <input
            className={styles.input}
            value={virusPrice}
            onChange={(e) => setVirusPrice(e.target.value)}
          />
        </label>
        <p className={styles.meta}>
          Ready viruses only. Camouflaged viruses cannot fill a virus bounty.
          You lock {formatMoney(bigBlackMarketBuyerTotal(parseGroupedInteger(virusPrice) || 0))}{" "}
          (price plus fee). Fill is all or nothing. Lasts 7 days.
        </p>
        <button
          type="button"
          className={styles.primary}
          disabled={busy !== null}
          onClick={() =>
            void run("virus-bounty", async () => {
              await createMarketVirusBounty({
                virusType,
                qty: parseGroupedInteger(virusQty),
                price: parseGroupedInteger(virusPrice),
              });
            })
          }
        >
          Post virus bounty
        </button>
      </section>
      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Virus bounties</h2>
        {virusBounties.length === 0 ? (
          <p className={styles.empty}>No virus bounties.</p>
        ) : (
          <ul className={styles.list}>
            {virusBounties.map((bounty) => (
              <li key={bounty.id} className={styles.row}>
                <VirusUsb virusType={bounty.virusType} size="row" />
                <div className={styles.rowInfo}>
                  <p className={styles.rowTitle}>
                    {bounty.virusName} · ×{formatMoney(bounty.qty)}
                  </p>
                  <p className={styles.rowMeta}>
                    <PlayerName nick={bounty.posterNick} /> ·{" "}
                    {formatMoney(bounty.price)} · you hold {formatMoney(bounty.viewerOwnedQty)}
                  </p>
                </div>
                {bounty.mine ? (
                  <button
                    type="button"
                    className={styles.secondary}
                    disabled={busy !== null}
                    onClick={() =>
                      void run(`cancel-virus-bounty:${bounty.id}`, async () => {
                        await cancelMarketVirusBounty(bounty.id);
                      })
                    }
                  >
                    Cancel
                  </button>
                ) : (
                  <button
                    type="button"
                    className={styles.primary}
                    disabled={
                      busy !== null || bounty.viewerOwnedQty < bounty.qty
                    }
                    onClick={() =>
                      void run(`fill-virus-bounty:${bounty.id}`, async () => {
                        await fillMarketVirusBounty(bounty.id);
                      })
                    }
                  >
                    Fill
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

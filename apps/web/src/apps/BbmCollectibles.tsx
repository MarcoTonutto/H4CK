import { useEffect, useState } from "react";
import {
  AMARKET_CARD_BACK_PATH,
  BIG_BLACK_MARKET_FEE_RATE,
  MARKET_LISTING_TTL_DAYS,
  NPC_DATA_SALE_PRICE_PER_UNIT,
  VIRUS_TYPE_IDS,
  VIRUS_TYPE_NAMES,
  amarketCardBuyerTotal,
  bigBlackMarketBuyerTotal,
  npcSalePrice,
  type AmarketListingView,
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
  buyAmarketStoreOffer,
  cancelAmarketBounty,
  cancelAmarketListing,
  cancelMarketListing,
  cancelMarketVirusBounty,
  createAmarketBounty,
  createAmarketListing,
  createMarketListing,
  createMarketVirusBounty,
  fillAmarketBounty,
  fillMarketVirusBounty,
  listVirusOnMarket,
  sellPacketNpc,
} from "../api/client";
import { BusyLabel } from "../components/Loading";
import { PlayerName } from "../components/PlayerName";
import { SubjectName } from "../components/SubjectName";
import {
  CamouflagedVirusIcon,
  DataIcon,
  VirusIcon,
} from "./BbmInventoryIcons";
import {
  findInventoryDataGroup,
  groupInventoryDataByTarget,
  inventoryDataGroupStatus,
} from "../lib/bbmInventoryGroups";
import styles from "./BigBlackMarket.module.css";

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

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

type StoreKind = "all" | "data" | "cards" | "viruses";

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
      <div className={styles.kindTabs} role="tablist" aria-label="Store filters">
        {(
          [
            ["all", "All"],
            ["data", "Data"],
            ["cards", "Cards"],
            ["viruses", "Viruses"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={styles.kindTab}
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

export function BbmCardStore({
  cards,
  query,
  kind,
  busy,
  money,
  onReload,
  onError,
  setBusy,
}: {
  cards: AmarketStatusResponse;
  query: string;
  kind: StoreKind;
  busy: string | null;
  money: number;
  onReload: () => Promise<void>;
  onError: (message: string) => void;
  setBusy: (value: string | null) => void;
}) {
  const q = query.trim().toLowerCase();
  const showCards = kind === "all" || kind === "cards";
  const showViruses = kind === "all" || kind === "viruses";
  const offers = !showCards
    ? []
    : cards.storeOffers.filter((offer) =>
        !q
          ? true
          : `${offer.cardName} ${offer.rarity} official`.toLowerCase().includes(q),
      );
  const listings = cards.listings.filter((listing) => {
    if (listing.mine) return false;
    if (listing.listingKind === "virus") {
      if (!showViruses) return false;
    } else if (!showCards) {
      return false;
    }
    if (!q) return true;
    const title =
      listing.listingKind === "virus"
        ? (listing.virusName ?? listing.cardName)
        : listing.cardName;
    return `${title} ${listing.sellerNick} ${listing.rarity}`.toLowerCase().includes(q);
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

  return (
    <>
      {showCards ? (
      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Official cards</h2>
        <p className={styles.hint}>
          Featured cards rotate every 3 UTC days. Next change on{" "}
          {cards.storeRotation.nextChangeOnUtc}.
        </p>
        {offers.length === 0 ? (
          <p className={styles.empty}>No matching official cards.</p>
        ) : (
          <ul className={styles.cardGrid}>
            {offers.map((offer) => (
              <li key={offer.cardId} className={styles.cardTile}>
                <img src={offer.imagePath} alt={offer.cardName} />
                <strong>{offer.cardName}</strong>
                <span>
                  {offer.rarity} · {formatMoney(offer.price)}
                </span>
                <button
                  type="button"
                  className={styles.primary}
                  disabled={
                    busy !== null ||
                    offer.purchasedByViewer ||
                    money < offer.price
                  }
                  onClick={() =>
                    void run(`store:${offer.cardId}`, async () => {
                      await buyAmarketStoreOffer(offer.cardId);
                    })
                  }
                >
                  <BusyLabel
                    busy={busy === `store:${offer.cardId}`}
                    idle={offer.purchasedByViewer ? "Bought" : "Buy"}
                    pending="Buying…"
                  />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      ) : null}
      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>
          {kind === "viruses"
            ? "Virus listings"
            : kind === "cards"
              ? "Card listings"
              : "Card and virus listings"}
        </h2>
        {listings.length === 0 ? (
          <p className={styles.empty}>No matching card or virus listings.</p>
        ) : (
          <ul className={styles.list}>
            {listings.map((listing) => (
              <CardListingRow
                key={listing.id}
                listing={listing}
                busy={busy}
                money={money}
                onBuy={() =>
                  void run(`buy-card:${listing.id}`, async () => {
                    await buyAmarketListing(listing.id);
                  })
                }
              />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

function CardListingRow({
  listing,
  busy,
  money,
  onBuy,
}: {
  listing: AmarketListingView;
  busy: string | null;
  money: number;
  onBuy: () => void;
}) {
  const title =
    listing.listingKind === "virus"
      ? (listing.virusName ?? listing.cardName)
      : listing.cardName;
  return (
    <li className={styles.row}>
      <div className={styles.rowInfo}>
        <p className={styles.rowTitle}>
          {listing.mine && listing.camouflagedVirus ? (
            <CamouflagedVirusIcon />
          ) : listing.listingKind === "virus" ? (
            <VirusIcon />
          ) : null}
          {title} · ×{listing.qty}
        </p>
        <p className={styles.rowMeta}>
          <PlayerName nick={listing.sellerNick} /> · {formatMoney(listing.price)}
        </p>
      </div>
      <button
        type="button"
        className={styles.primary}
        disabled={
          busy !== null || money < amarketCardBuyerTotal(listing.price)
        }
        onClick={onBuy}
      >
        <BusyLabel
          busy={busy === `buy-card:${listing.id}`}
          idle={`Buy · ${formatMoney(amarketCardBuyerTotal(listing.price))}`}
          pending="Buying…"
        />
      </button>
    </li>
  );
}

export type BbmDetailTarget =
  | {
      kind: "data";
      subjectKind: MarketPacketOption["subjectKind"];
      subjectId: string;
    }
  | { kind: "virus"; id: string }
  | { kind: "card"; id: string };

export function BbmInventory({
  packets,
  viruses,
  cards,
  query,
  kind,
  onKind,
  onQuery,
  onOpen,
}: {
  packets: MarketPacketOption[];
  viruses: VirusItemView[];
  cards: AmarketStatusResponse | null;
  query: string;
  kind: StoreKind;
  onKind: (kind: StoreKind) => void;
  onQuery: (query: string) => void;
  onOpen: (target: BbmDetailTarget) => void;
}) {
  const q = query.trim().toLowerCase();
  const dataRows = groupInventoryDataByTarget(packets).filter((group) =>
    !q ? true : group.subjectLabel.toLowerCase().includes(q),
  );
  const virusRows = viruses.filter((v) => {
    if (!q) return true;
    const name = v.youAreCreator || !v.camouflaged ? v.name : "Camouflaged item";
    return name.toLowerCase().includes(q);
  });
  const ownedCards =
    cards?.series.flatMap((series) =>
      series.cards
        .filter((card) => card.owned)
        .map((card) => ({ ...card, seriesName: series.name, rarity: series.rarity })),
    ) ?? [];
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
            <ul className={styles.list}>
              {dataRows.map((group) => (
                <li key={group.key}>
                  <button
                    type="button"
                    className={styles.rowButton}
                    onClick={() =>
                      onOpen({
                        kind: "data",
                        subjectKind: group.subjectKind,
                        subjectId: group.subjectId,
                      })
                    }
                  >
                    <DataIcon />
                    <div className={styles.rowInfo}>
                      <p className={styles.rowTitle}>
                        {group.subjectLabel} · ×{group.qty}
                      </p>
                      <p className={styles.rowMeta}>
                        {inventoryDataGroupStatus(group)}
                      </p>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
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
                      {camouflaged ? <CamouflagedVirusIcon /> : <VirusIcon />}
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
          <h2 className={styles.panelTitle}>Cards and album</h2>
          {cards ? (
            cards.series.map((series) => (
              <div key={series.seriesId} className={styles.seriesBlock}>
                <p className={styles.hint}>
                  {series.name} · {series.ownedUnique}/{series.totalCards} · prize{" "}
                  {formatMoney(series.prize)}
                  {series.timesCompleted > 0
                    ? ` · completed ${series.timesCompleted}`
                    : ""}
                </p>
                <ul className={styles.cardGrid}>
                  {series.cards
                    .filter((card) =>
                      kind === "cards" && q
                        ? cardRows.some((row) => row.cardId === card.cardId) ||
                          !card.owned
                        : true,
                    )
                    .map((card) => (
                      <li key={card.cardId}>
                        <button
                          type="button"
                          className={styles.cardTileButton}
                          onClick={() =>
                            onOpen({ kind: "card", id: card.cardId })
                          }
                        >
                          <img
                            src={
                              card.owned
                                ? card.imagePath
                                : AMARKET_CARD_BACK_PATH
                            }
                            alt={card.owned ? card.name : "Hidden card"}
                          />
                          <strong>{card.owned ? card.name : "???"}</strong>
                          <span>
                            {card.owned
                              ? `×${card.qty}${card.listedQty ? ` · listed ${card.listedQty}` : ""}`
                              : "Missing"}
                          </span>
                        </button>
                      </li>
                    ))}
                </ul>
              </div>
            ))
          ) : (
            <p className={styles.empty}>Card album is unavailable.</p>
          )}
        </section>
      ) : null}
    </>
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
}) {
  const [qty, setQty] = useState(1);
  const [pricePerUnit, setPricePerUnit] = useState("130");
  const [sellToPlayers, setSellToPlayers] = useState(false);
  const [cardQty, setCardQty] = useState("1");
  const [cardPrice, setCardPrice] = useState("");
  const [virusPrice, setVirusPrice] = useState("");

  const dataGroup =
    target.kind === "data"
      ? findInventoryDataGroup(packets, target.subjectKind, target.subjectId)
      : null;
  const virus =
    target.kind === "virus"
      ? (viruses.find((row) => row.id === target.id) ?? null)
      : null;
  const card =
    target.kind === "card" ? findAlbumCard(cards, target.id) : null;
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
            row.cardId === card.cardId,
        );
  const virusListing =
    virus == null
      ? null
      : ((cards?.listings ?? []).find(
          (row) =>
            row.mine && row.listingKind === "virus" && row.id === virus.id,
        ) ?? null);

  const maxQty = dataGroup?.availableQty ?? 1;
  const canSellData = dataGroup != null && dataGroup.availableQty > 0;
  const perUnitParsed = Number(pricePerUnit);
  const perUnitOk = Number.isInteger(perUnitParsed) && perUnitParsed >= 0;
  const listTotal = perUnitOk ? perUnitParsed * qty : 0;
  const feePct = Math.round((feeRate ?? BIG_BLACK_MARKET_FEE_RATE) * 100);

  useEffect(() => {
    setQty(1);
    setPricePerUnit("130");
    setSellToPlayers(false);
    setCardQty("1");
    setCardPrice("");
    setVirusPrice("");
  }, [
    target.kind,
    target.kind === "data" ? target.subjectKind : "",
    target.kind === "data" ? target.subjectId : target.id,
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
            {canSellData
              ? `${dataGroup.listedQty} of this data is listed on BigBlackMarket. Cancel a listing to sell that part or use it.`
              : "This data is listed on BigBlackMarket. Cancel the listing to sell it or use it."}
          </p>
          {dataListings.map((dataListing) => (
            <div key={dataListing.id}>
              <p className={styles.meta}>
                Listed for {formatMoney(dataListing.price)} ·{" "}
                {dataListing.dataQty} data
              </p>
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
          <DataIcon />
          <div>
            <h2 className={styles.panelTitle}>
              <SubjectName
                label={dataGroup.subjectLabel}
                kind={dataGroup.subjectKind}
              />
            </h2>
            <p className={styles.meta}>
              {dataGroup.qty} data · {subjectKindLabel(dataGroup.subjectKind)}
            </p>
            {dataGroup.listedQty > 0 ? (
              <p className={styles.meta}>
                {dataGroup.availableQty} free to sell · {dataGroup.listedQty}{" "}
                listed
              </p>
            ) : null}
          </div>
        </div>
        {canSellData ? (
          <>
            <p className={styles.hint}>
              {sellToPlayers
                ? `List ${qty} of your ${maxQty} data on ${dataGroup.subjectLabel}.`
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
                  Listing total {formatMoney(listTotal)}. Buyer and seller each
                  pay a {feePct} percent fee when it sells.
                </p>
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
                        `Choose how many data to sell (1 to ${maxQty})`,
                      );
                      return;
                    }
                    if (!perUnitOk) {
                      onError(
                        "Price per data must be a whole number of 0 or more",
                      );
                      return;
                    }
                    void run("list-data", async () => {
                      await createMarketListing({
                        subjectKind: dataGroup.subjectKind,
                        subjectId: dataGroup.subjectId,
                        qty: sellQty,
                        price: perUnitParsed * sellQty,
                      });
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
                        `Choose how many data to sell (1 to ${maxQty})`,
                      );
                      return;
                    }
                    void run("sell-data", async () => {
                      await sellPacketNpc({
                        subjectKind: dataGroup.subjectKind,
                        subjectId: dataGroup.subjectId,
                        qty: sellQty,
                      });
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
          <p className={styles.empty}>This card is no longer in the album.</p>
        </section>
      );
    }
    const available = card.availableQty;
    return (
      <section className={styles.panel}>
        <div className={styles.detailCard}>
          <img
            src={card.owned ? card.imagePath : AMARKET_CARD_BACK_PATH}
            alt={card.owned ? card.name : "Hidden card"}
          />
          <h2 className={styles.panelTitle}>
            {card.owned ? card.name : "???"}
          </h2>
          <p className={styles.meta}>
            {card.seriesName} · {card.rarity}
          </p>
          <p className={styles.meta}>
            {card.owned
              ? `${card.qty} held · ${available} free to sell${
                  card.listedQty ? ` · ${card.listedQty} listed` : ""
                }`
              : "Missing"}
          </p>
        </div>
        {!card.owned ? (
          <p className={styles.hint}>
            You do not own this card yet. It cannot be sold.
          </p>
        ) : (
          <>
            {cardListings.length > 0 ? (
              <ul className={styles.list}>
                {cardListings.map((listing) => (
                  <li key={listing.id} className={styles.row}>
                    <div className={styles.rowInfo}>
                      <p className={styles.rowTitle}>
                        Listed · ×{listing.qty}
                      </p>
                      <p className={styles.rowMeta}>
                        {formatMoney(listing.price)}
                      </p>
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
            {available > 0 ? (
              <>
                <label className={styles.label}>
                  Quantity
                  <input
                    className={styles.input}
                    type="number"
                    min={1}
                    max={available}
                    step={1}
                    value={cardQty}
                    disabled={busy !== null}
                    onChange={(e) => setCardQty(e.target.value)}
                  />
                </label>
                <label className={styles.label}>
                  Total price
                  <input
                    className={styles.input}
                    type="number"
                    min={0}
                    step={1}
                    value={cardPrice}
                    disabled={busy !== null}
                    onChange={(e) => setCardPrice(e.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className={styles.primary}
                  disabled={busy !== null}
                  onClick={() => {
                    const sellQty = Number(cardQty);
                    const price = Number(cardPrice);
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
                    if (!Number.isInteger(price) || price < 0) {
                      onError(
                        "Total price must be a whole number of 0 or more",
                      );
                      return;
                    }
                    void run("list-card", async () => {
                      await createAmarketListing({
                        cardId: card.cardId,
                        qty: sellQty,
                        price,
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
            ) : (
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
        {camouflaged ? <CamouflagedVirusIcon /> : <VirusIcon />}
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
        </div>
      </div>
      {virus.status === "listed_market" || virus.status === "listed_amarket" ? (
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
              min={0}
              step={1}
              value={virusPrice}
              disabled={busy !== null}
              onChange={(e) => setVirusPrice(e.target.value)}
            />
          </label>
          <button
            type="button"
            className={styles.primary}
            disabled={busy !== null}
            onClick={() => {
              const price = Number(virusPrice);
              if (!Number.isInteger(price) || price < 0) {
                onError("Total price must be a whole number of 0 or more");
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
          You lock {formatMoney(bigBlackMarketBuyerTotal(Number(cardPrice) || 0))}{" "}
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
                qty: Number(cardQty),
                price: Number(cardPrice),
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
              <li key={bounty.id} className={styles.row}>
                <div className={styles.rowInfo}>
                  <p className={styles.rowTitle}>
                    {bounty.cardName} · ×{bounty.qty}
                  </p>
                  <p className={styles.rowMeta}>
                    <PlayerName nick={bounty.posterNick} /> ·{" "}
                    {formatMoney(bounty.price)} · you own {bounty.viewerOwnedQty}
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
                  <button
                    type="button"
                    className={styles.primary}
                    disabled={busy !== null || bounty.viewerOwnedQty < bounty.qty}
                    onClick={() =>
                      void run(`fill-card-bounty:${bounty.id}`, async () => {
                        await fillAmarketBounty(bounty.id);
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
          You lock {formatMoney(bigBlackMarketBuyerTotal(Number(virusPrice) || 0))}{" "}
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
                qty: Number(virusQty),
                price: Number(virusPrice),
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
                <VirusIcon />
                <div className={styles.rowInfo}>
                  <p className={styles.rowTitle}>
                    {bounty.virusName} · ×{bounty.qty}
                  </p>
                  <p className={styles.rowMeta}>
                    <PlayerName nick={bounty.posterNick} /> ·{" "}
                    {formatMoney(bounty.price)} · you hold {bounty.viewerOwnedQty}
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

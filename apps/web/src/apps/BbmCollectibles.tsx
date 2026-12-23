import { useMemo, useState } from "react";
import {
  AMARKET_CARD_BACK_PATH,
  VIRUS_TYPE_IDS,
  VIRUS_TYPE_NAMES,
  amarketCardBuyerTotal,
  bigBlackMarketBuyerTotal,
  type AmarketListingView,
  type AmarketStatusResponse,
  type MarketVirusBounty,
  type VirusItemStatus,
  type VirusItemView,
  type VirusStatusResponse,
  type VirusTypeId,
} from "@h4ck/shared";
import {
  buyAmarketListing,
  buyAmarketStoreOffer,
  cancelAmarketBounty,
  cancelAmarketListing,
  cancelMarketVirusBounty,
  createAmarketBounty,
  createAmarketListing,
  createMarketVirusBounty,
  fillAmarketBounty,
  fillMarketVirusBounty,
  listVirusOnMarket,
} from "../api/client";
import { BusyLabel } from "../components/Loading";
import { PlayerName } from "../components/PlayerName";
import {
  CamouflagedVirusIcon,
  DataIcon,
  VirusIcon,
} from "./BbmInventoryIcons";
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

export function BbmInventory({
  packets,
  viruses,
  cards,
  query,
  kind,
  onKind,
  onQuery,
}: {
  packets: Array<{
    id: string;
    subjectLabel: string;
    qty: number;
    listed: boolean;
  }>;
  viruses: VirusItemView[];
  cards: AmarketStatusResponse | null;
  query: string;
  kind: StoreKind;
  onKind: (kind: StoreKind) => void;
  onQuery: (query: string) => void;
}) {
  const q = query.trim().toLowerCase();
  const dataRows = packets.filter((p) =>
    !q ? true : p.subjectLabel.toLowerCase().includes(q),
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
              {dataRows.map((packet) => (
                <li key={packet.id} className={styles.row}>
                  <DataIcon />
                  <div className={styles.rowInfo}>
                    <p className={styles.rowTitle}>
                      {packet.subjectLabel} · ×{packet.qty}
                    </p>
                    <p className={styles.rowMeta}>
                      {packet.listed ? "Listed or reserved" : "Ready"}
                    </p>
                  </div>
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
                  <li key={virus.id} className={styles.row}>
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
                      <li key={card.cardId} className={styles.cardTile}>
                        <img
                          src={card.owned ? card.imagePath : AMARKET_CARD_BACK_PATH}
                          alt={card.owned ? card.name : "Hidden card"}
                        />
                        <strong>{card.owned ? card.name : "???"}</strong>
                        <span>
                          {card.owned
                            ? `×${card.qty}${card.listedQty ? ` · listed ${card.listedQty}` : ""}`
                            : "Missing"}
                        </span>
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

export function BbmSellExtras({
  cards,
  viruses,
  busy,
  onReload,
  onError,
  setBusy,
}: {
  cards: AmarketStatusResponse | null;
  viruses: VirusStatusResponse | null;
  busy: string | null;
  onReload: () => Promise<void>;
  onError: (message: string) => void;
  setBusy: (value: string | null) => void;
}) {
  const [cardId, setCardId] = useState("");
  const [cardQty, setCardQty] = useState("1");
  const [cardPrice, setCardPrice] = useState("");
  const [virusId, setVirusId] = useState("");
  const [virusPrice, setVirusPrice] = useState("");

  const listableCards = useMemo(() => {
    const out: Array<{ cardId: string; name: string; available: number }> = [];
    for (const series of cards?.series ?? []) {
      for (const card of series.cards) {
        if (card.availableQty > 0) {
          out.push({
            cardId: card.cardId,
            name: card.name,
            available: card.availableQty,
          });
        }
      }
    }
    return out;
  }, [cards]);

  const listableViruses = (viruses?.inventory ?? []).filter(
    (v) => v.status === "ready" && !v.camouflaged,
  );
  const myCardListings = (cards?.listings ?? []).filter((l) => l.mine);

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
        <h2 className={styles.panelTitle}>Sell a card</h2>
        <label className={styles.label}>
          Card
          <select
            className={styles.input}
            value={cardId}
            onChange={(e) => setCardId(e.target.value)}
          >
            <option value="">Choose card</option>
            {listableCards.map((card) => (
              <option key={card.cardId} value={card.cardId}>
                {card.name} (×{card.available})
              </option>
            ))}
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
        <button
          type="button"
          className={styles.primary}
          disabled={busy !== null || !cardId}
          onClick={() =>
            void run("list-card", async () => {
              await createAmarketListing({
                cardId,
                qty: Number(cardQty),
                price: Number(cardPrice),
              });
            })
          }
        >
          List card
        </button>
      </section>
      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Sell a virus</h2>
        <p className={styles.meta}>
          Only a ready virus that is not camouflaged can be listed. A
          camouflaged virus stays in inventory and cannot be sold here.
        </p>
        <label className={styles.label}>
          Virus
          <select
            className={styles.input}
            value={virusId}
            onChange={(e) => setVirusId(e.target.value)}
          >
            <option value="">Choose virus</option>
            {listableViruses.map((virus) => (
              <option key={virus.id} value={virus.id}>
                {virus.name}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.label}>
          Total price
          <input
            className={styles.input}
            value={virusPrice}
            onChange={(e) => setVirusPrice(e.target.value)}
          />
        </label>
        <button
          type="button"
          className={styles.primary}
          disabled={busy !== null || !virusId}
          onClick={() =>
            void run("list-virus", async () => {
              await listVirusOnMarket(virusId, Number(virusPrice) || 0);
            })
          }
        >
          List virus
        </button>
      </section>
      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Your card and virus listings</h2>
        {myCardListings.length === 0 ? (
          <p className={styles.empty}>No card or plain virus listings.</p>
        ) : (
          <ul className={styles.list}>
            {myCardListings.map((listing) => (
              <li key={listing.id} className={styles.row}>
                <div className={styles.rowInfo}>
                  <p className={styles.rowTitle}>
                    {listing.listingKind === "virus"
                      ? (listing.virusName ?? listing.cardName)
                      : listing.cardName}{" "}
                    · ×{listing.qty}
                  </p>
                  <p className={styles.rowMeta}>{formatMoney(listing.price)}</p>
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
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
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

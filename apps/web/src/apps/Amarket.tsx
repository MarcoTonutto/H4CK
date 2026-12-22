import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AMARKET_CARD_BACK_PATH,
  amarketCardBuyerTotal,
  type AmarketListingView,
  type AmarketStatusResponse,
  type AmarketStoreOfferView,
} from "@h4ck/shared";
import {
  buyAmarketListing,
  buyAmarketStoreOffer,
  cancelAmarketBounty,
  cancelAmarketListing,
  createAmarketBounty,
  createAmarketListing,
  fetchAmarket,
  fillAmarketBounty,
} from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { PlayerName } from "../components/PlayerName";
import { resolveLoadPhase } from "../lib/loadState";
import { AmarketCard3D } from "./AmarketCard3D";
import styles from "./Amarket.module.css";

interface Props {
  onClose: () => void;
}

type Tab = "store" | "inventory" | "sell" | "requests";
type MarketView = "grid" | "list";

type DetailTarget =
  | { kind: "listing"; listing: AmarketListingView }
  | { kind: "storeOffer"; offer: AmarketStoreOfferView }
  | {
      kind: "albumCard";
      cardId: string;
      name: string;
      imagePath: string;
      rarity: string;
      seriesName: string;
      qty: number;
      listedQty: number;
      availableQty: number;
      owned: boolean;
    }
  | null;

function formatMoney(n: number): string {
  return n.toLocaleString("en-US");
}

function listingTitle(listing: AmarketListingView): string {
  if (listing.listingKind === "virus") {
    return listing.virusName ?? listing.cardName;
  }
  return listing.cardName;
}

function listingHasCardArt(listing: AmarketListingView): boolean {
  return listing.listingKind !== "virus" && Boolean(listing.imagePath);
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function AmarketApp({ onClose }: Props) {
  const [status, setStatus] = useState<AmarketStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [tab, setTab] = useState<Tab>("store");
  const [detail, setDetail] = useState<DetailTarget>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [marketView, setMarketView] = useState<MarketView>("grid");
  const [listCardId, setListCardId] = useState("");
  const [listQty, setListQty] = useState("1");
  const [listPrice, setListPrice] = useState("");
  const [bountyCardId, setBountyCardId] = useState("");
  const [bountyQty, setBountyQty] = useState("1");
  const [bountyPrice, setBountyPrice] = useState("");
  const [nowMs, setNowMs] = useState(() => Date.now());

  const reload = useCallback(async () => {
    setLoadError(false);
    try {
      const next = await fetchAmarket();
      setStatus(next);
      setError(null);
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const suggestedMap = useMemo(() => {
    const m = new Map<string, { suggested: number; source: string }>();
    for (const s of status?.suggestedPrices ?? []) {
      m.set(s.cardId, { suggested: s.suggested, source: s.source });
    }
    return m;
  }, [status]);

  const listable = useMemo(() => {
    const out: Array<{ cardId: string; name: string; available: number }> = [];
    for (const series of status?.series ?? []) {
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
  }, [status]);

  const myListings = useMemo(
    () => (status?.listings ?? []).filter((l) => l.mine),
    [status],
  );
  const marketListings = useMemo(
    () => (status?.listings ?? []).filter((l) => !l.mine),
    [status],
  );

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setBusy(false);
    }
  }

  function switchTab(next: Tab) {
    setTab(next);
    setDetail(null);
    setFullscreen(false);
    setError(null);
  }

  const phase = resolveLoadPhase({
    loading: status == null && !loadError,
    error: loadError ? "load failed" : null,
    settled: status != null || loadError,
    isEmpty: false,
  });

  const liveListing =
    detail?.kind === "listing"
      ? (status?.listings.find((l) => l.id === detail.listing.id) ?? null)
      : null;

  const liveOffer =
    detail?.kind === "storeOffer"
      ? (status?.storeOffers.find((o) => o.cardId === detail.offer.cardId) ??
        null)
      : null;

  const msUntilChange = status
    ? Math.max(
        0,
        Date.parse(`${status.storeRotation.nextChangeOnUtc}T00:00:00.000Z`) -
          nowMs,
      )
    : 0;

  const fullscreenCard =
    fullscreen && detail
      ? detail.kind === "albumCard" && detail.owned
        ? {
            name: detail.name,
            imagePath: detail.imagePath,
            rarity: detail.rarity,
          }
        : detail.kind === "listing" && listingHasCardArt(detail.listing)
          ? {
              name: listingTitle(detail.listing),
              imagePath: detail.listing.imagePath,
              rarity: detail.listing.rarity,
            }
          : detail.kind === "storeOffer"
            ? {
                name: detail.offer.cardName,
                imagePath: detail.offer.imagePath,
                rarity: detail.offer.rarity,
              }
            : null
      : null;

  return (
    <div className={styles.shell} data-app="amarket">
      <header className={styles.topBar}>
        <button
          type="button"
          className={styles.close}
          onClick={onClose}
          aria-label="Home"
          title="Home"
        >
          Close
        </button>
        <h1 className={styles.logo}>
          A<span className={styles.logoMark}>market</span>
        </h1>
        {status && (
          <div className={styles.balance}>
            <span className={styles.balanceLabel}>Balance</span>
            <span className={styles.balanceValue}>
              {formatMoney(status.money)}
            </span>
          </div>
        )}
      </header>

      <nav className={styles.nav} aria-label="Amarket sections">
        {(
          [
            ["store", "Store"],
            ["inventory", "Inventory"],
            ["sell", "Sell"],
            ["requests", "Requests"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`${styles.navBtn} ${tab === id ? styles.navBtnActive : ""}`}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => switchTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>

      <div className={styles.body}>
        {phase === "loading" && <LoadingBlock label="Loading Amarket" />}
        {phase === "error" && (
          <p className={styles.error}>Could not load Amarket.</p>
        )}
        {status && (
          <>
            <div className={styles.banner}>
              <strong>Inventory album</strong>
              {" · "}
              Cards come from Amarket trades or while playing.
              {" · "}
              Game day {status.gameDayUtc}
            </div>
            {error && <p className={styles.error}>{error}</p>}

            {detail && (
              <div className={styles.detail}>
                <div className={styles.backRow}>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnSecondary}`}
                    onClick={() => {
                      setDetail(null);
                      setFullscreen(false);
                    }}
                  >
                    Back
                  </button>
                </div>
                <div className={styles.detailHero}>
                  {detail.kind === "albumCard" && !detail.owned ? (
                    <div className={styles.productImgWrap}>
                      <img
                        className={styles.productImg}
                        src={AMARKET_CARD_BACK_PATH}
                        alt="Card back"
                      />
                    </div>
                  ) : (
                    {detail.kind === "listing" &&
                    !listingHasCardArt(detail.listing) ? (
                      <div className={styles.productImgWrap}>
                        <span className={styles.productName}>
                          {listingTitle(detail.listing)}
                        </span>
                      </div>
                    ) : (
                      <img
                        src={
                          detail.kind === "listing"
                            ? detail.listing.imagePath
                            : detail.kind === "storeOffer"
                              ? detail.offer.imagePath
                              : detail.imagePath
                        }
                        alt={
                          detail.kind === "listing"
                            ? listingTitle(detail.listing)
                            : detail.kind === "storeOffer"
                              ? detail.offer.cardName
                              : detail.name
                        }
                      />
                    )}
                  )}
                  <div className={styles.detailInfo}>
                    {detail.kind === "albumCard" && !detail.owned ? (
                      <>
                        <h2 className={styles.detailTitle}>Unknown card</h2>
                        <span className={styles.badge}>Missing</span>
                        <p className={styles.meta}>
                          Collect this card to reveal it.
                        </p>
                      </>
                    ) : (
                      <>
                        <h2 className={styles.detailTitle}>
                          {detail.kind === "listing"
                            ? listingTitle(detail.listing)
                            : detail.kind === "storeOffer"
                              ? detail.offer.cardName
                              : detail.name}
                        </h2>
                        <span className={styles.badge}>
                          {detail.kind === "listing"
                            ? `${detail.listing.rarity} · ×${detail.listing.qty}`
                            : detail.kind === "storeOffer"
                              ? detail.offer.rarity
                              : `${detail.rarity}${detail.owned ? " · owned" : ""}`}
                        </span>
                        {detail.kind === "listing" && (
                          <>
                            <p className={styles.detailPrice}>
                              {formatMoney(detail.listing.price)}
                            </p>
                            <p className={styles.meta}>
                              Buyer pays{" "}
                              {formatMoney(
                                amarketCardBuyerTotal(detail.listing.price),
                              )}{" "}
                              (includes fee)
                            </p>
                            <p className={styles.sellerLine}>
                              Sold by{" "}
                              <PlayerName nick={detail.listing.sellerNick} />
                            </p>
                          </>
                        )}
                        {detail.kind === "storeOffer" && (
                          <>
                            <p className={styles.detailPrice}>
                              {formatMoney(detail.offer.price)}
                            </p>
                            <p className={styles.meta}>
                              Official Store offer · money sink
                            </p>
                            {(liveOffer?.purchasedByViewer ||
                              detail.offer.purchasedByViewer) && (
                              <span
                                className={`${styles.badge} ${styles.badgeSold}`}
                              >
                                Already bought this cycle
                              </span>
                            )}
                          </>
                        )}
                        {detail.kind === "albumCard" && (
                          <p className={styles.meta}>
                            {detail.seriesName} · qty {detail.qty}
                            {detail.listedQty > 0
                              ? ` · listed ${detail.listedQty}`
                              : ""}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                </div>
                <div className={styles.detailCtaBar}>
                  {detail.kind === "albumCard" && detail.owned && (
                    <button
                      type="button"
                      className={styles.btn}
                      onClick={() => setFullscreen(true)}
                    >
                      View full screen
                    </button>
                  )}
                  {(detail.kind === "listing" ||
                    detail.kind === "storeOffer") && (
                    <button
                      type="button"
                      className={`${styles.btn} ${styles.btnSecondary}`}
                      onClick={() => setFullscreen(true)}
                    >
                      View full screen
                    </button>
                  )}
                  {detail.kind === "listing" &&
                    (detail.listing.mine || liveListing?.mine ? (
                      <button
                        type="button"
                        className={`${styles.btn} ${styles.btnDanger}`}
                        disabled={busy || !liveListing}
                        onClick={() =>
                          void run(async () => {
                            await cancelAmarketListing(detail.listing.id);
                            setDetail(null);
                            await reload();
                          })
                        }
                      >
                        <BusyLabel
                          busy={busy}
                          idle="Cancel listing"
                          pending="Cancelling…"
                        />
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={styles.btn}
                        disabled={busy || !liveListing}
                        onClick={() =>
                          void run(async () => {
                            const next = await buyAmarketListing(
                              detail.listing.id,
                            );
                            setStatus(next);
                            setDetail(null);
                          })
                        }
                      >
                        <BusyLabel
                          busy={busy}
                          idle="Buy now"
                          pending="Buying…"
                        />
                      </button>
                    ))}
                  {detail.kind === "storeOffer" && (
                    <button
                      type="button"
                      className={styles.btn}
                      disabled={
                        busy ||
                        !liveOffer ||
                        liveOffer.purchasedByViewer ||
                        detail.offer.purchasedByViewer
                      }
                      onClick={() =>
                        void run(async () => {
                          const next = await buyAmarketStoreOffer(
                            detail.offer.cardId,
                          );
                          setStatus(next);
                          setDetail(null);
                        })
                      }
                    >
                      <BusyLabel
                        busy={busy}
                        idle="Buy now"
                        pending="Buying…"
                      />
                    </button>
                  )}
                </div>
              </div>
            )}

            {!detail && tab === "store" && (
              <section>
                <h2 className={styles.sectionTitle}>Store</h2>
                <p className={styles.meta}>
                  Featured cards rotate every 3 UTC days. Next change in{" "}
                  {formatCountdown(msUntilChange)}.
                </p>
                <div className={styles.viewToggle} role="group" aria-label="Card view">
                  <button
                    type="button"
                    className={`${styles.viewBtn} ${marketView === "grid" ? styles.viewBtnActive : ""}`}
                    aria-pressed={marketView === "grid"}
                    onClick={() => setMarketView("grid")}
                  >
                    Grid
                  </button>
                  <button
                    type="button"
                    className={`${styles.viewBtn} ${marketView === "list" ? styles.viewBtnActive : ""}`}
                    aria-pressed={marketView === "list"}
                    onClick={() => setMarketView("list")}
                  >
                    List
                  </button>
                </div>
                <h3 className={styles.subTitle}>Featured cards</h3>
                {status.storeOffers.length === 0 && (
                  <p className={styles.meta}>No featured cards this cycle.</p>
                )}
                <div
                  className={
                    marketView === "grid" ? styles.productGrid : styles.listStack
                  }
                >
                  {status.storeOffers.map((offer) =>
                    marketView === "grid" ? (
                      <button
                        key={offer.cardId}
                        type="button"
                        className={styles.productCard}
                        onClick={() => setDetail({ kind: "storeOffer", offer })}
                      >
                        <div className={styles.productImgWrap}>
                          <img
                            className={styles.productImg}
                            src={offer.imagePath}
                            alt={offer.cardName}
                            loading="lazy"
                          />
                        </div>
                        <div className={styles.productBody}>
                          <span className={styles.productName}>
                            {offer.cardName}
                          </span>
                          <span className={styles.productPrice}>
                            {formatMoney(offer.price)}
                          </span>
                          <span className={styles.productMeta}>
                            {offer.rarity}
                            {offer.purchasedByViewer ? " · bought" : ""}
                          </span>
                          <span className={styles.productMeta}>
                            Official Store
                          </span>
                        </div>
                      </button>
                    ) : (
                      <button
                        key={offer.cardId}
                        type="button"
                        className={styles.listCard}
                        onClick={() => setDetail({ kind: "storeOffer", offer })}
                      >
                        <img src={offer.imagePath} alt={offer.cardName} />
                        <div className={styles.listBody}>
                          <strong className={styles.productName}>
                            {offer.cardName}
                          </strong>
                          <span className={styles.productPrice}>
                            {formatMoney(offer.price)}
                          </span>
                          <span className={styles.productMeta}>
                            {offer.rarity}
                            {offer.purchasedByViewer ? " · bought" : ""}
                          </span>
                          <span className={styles.productMeta}>
                            Official Store
                          </span>
                        </div>
                      </button>
                    ),
                  )}
                </div>

                <h3 className={styles.subTitle}>Player listings</h3>
                {marketListings.length === 0 && (
                  <p className={styles.meta}>No player listings right now.</p>
                )}
                <div
                  className={
                    marketView === "grid" ? styles.productGrid : styles.listStack
                  }
                >
                  {marketListings.map((listing) =>
                    marketView === "grid" ? (
                      <button
                        key={listing.id}
                        type="button"
                        className={styles.productCard}
                        onClick={() => setDetail({ kind: "listing", listing })}
                      >
                        {listingHasCardArt(listing) ? (
                          <div className={styles.productImgWrap}>
                            <img
                              className={styles.productImg}
                              src={listing.imagePath}
                              alt={listingTitle(listing)}
                              loading="lazy"
                            />
                          </div>
                        ) : null}
                        <div className={styles.productBody}>
                          <span className={styles.productName}>
                            {listingTitle(listing)}
                          </span>
                          <span className={styles.productPrice}>
                            {formatMoney(listing.price)}
                          </span>
                          <span className={styles.productMeta}>
                            ×{listing.qty} · buyer pays{" "}
                            {formatMoney(amarketCardBuyerTotal(listing.price))}
                          </span>
                          <span className={styles.productMeta}>
                            Seller: {listing.sellerNick}
                          </span>
                        </div>
                      </button>
                    ) : (
                      <button
                        key={listing.id}
                        type="button"
                        className={styles.listCard}
                        onClick={() => setDetail({ kind: "listing", listing })}
                      >
                        {listingHasCardArt(listing) ? (
                          <img
                            src={listing.imagePath}
                            alt={listingTitle(listing)}
                          />
                        ) : null}
                        <div className={styles.listBody}>
                          <strong className={styles.productName}>
                            {listingTitle(listing)}
                          </strong>
                          <span className={styles.productPrice}>
                            {formatMoney(listing.price)}
                          </span>
                          <span className={styles.productMeta}>
                            ×{listing.qty} · buyer pays{" "}
                            {formatMoney(amarketCardBuyerTotal(listing.price))}
                          </span>
                          <span className={styles.productMeta}>
                            Seller: {listing.sellerNick}
                          </span>
                        </div>
                      </button>
                    ),
                  )}
                </div>
              </section>
            )}

            {!detail && tab === "inventory" && (
              <div>
                <h2 className={styles.sectionTitle}>Inventory</h2>
                <p className={styles.meta}>
                  The album lives here. Complete a set to earn its prize. Each
                  card in the set then loses one copy, and you can complete the
                  set again. Missing cards stay hidden.
                </p>
                {status.series.map((series) => (
                  <section key={series.seriesId} className={styles.seriesBlock}>
                    <div className={styles.seriesHead}>
                      <h2>
                        {series.name}{" "}
                        <span className={styles.meta}>
                          ({series.rarity}) {series.ownedUnique}/
                          {series.totalCards}
                        </span>
                      </h2>
                      <span className={styles.meta}>
                        Prize {formatMoney(series.prize)}
                        {series.timesCompleted > 0
                          ? ` · completed ${series.timesCompleted}`
                          : ""}
                      </span>
                    </div>
                    <div className={styles.collectionGrid}>
                      {series.cards.map((card) => (
                        <button
                          key={card.cardId}
                          type="button"
                          className={styles.productCard}
                          onClick={() =>
                            setDetail({
                              kind: "albumCard",
                              cardId: card.cardId,
                              name: card.name,
                              imagePath: card.imagePath,
                              rarity: series.rarity,
                              seriesName: series.name,
                              qty: card.qty,
                              listedQty: card.listedQty,
                              availableQty: card.availableQty,
                              owned: card.owned,
                            })
                          }
                        >
                          <div className={styles.productImgWrap}>
                            <img
                              className={styles.productImg}
                              src={
                                card.owned
                                  ? card.imagePath
                                  : AMARKET_CARD_BACK_PATH
                              }
                              alt={card.owned ? card.name : "Hidden card"}
                              loading="lazy"
                            />
                          </div>
                          <div className={styles.productBody}>
                            {card.owned ? (
                              <>
                                <span className={styles.productName}>
                                  {card.name}
                                </span>
                                <span className={styles.productMeta}>
                                  {card.qty > 1 ? `×${card.qty}` : "Owned"}
                                  {card.listedQty > 0
                                    ? ` · listed ${card.listedQty}`
                                    : ""}
                                </span>
                              </>
                            ) : (
                              <span className={styles.productMeta}>???</span>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}

            {!detail && tab === "sell" && (
              <>
                <section className={styles.panel}>
                  <h2 className={styles.sectionTitle}>Sell a card</h2>
                  <div className={styles.row}>
                    <select
                      className={styles.select}
                      value={listCardId}
                      onChange={(e) => {
                        setListCardId(e.target.value);
                        const sug = suggestedMap.get(e.target.value);
                        if (sug) setListPrice(String(sug.suggested));
                      }}
                    >
                      <option value="">Choose card</option>
                      {listable.map((c) => (
                        <option key={c.cardId} value={c.cardId}>
                          {c.name} (×{c.available})
                        </option>
                      ))}
                    </select>
                    <input
                      className={styles.input}
                      inputMode="numeric"
                      value={listQty}
                      onChange={(e) => setListQty(e.target.value)}
                      aria-label="Quantity"
                      placeholder="Qty"
                    />
                    <input
                      className={styles.input}
                      inputMode="numeric"
                      value={listPrice}
                      onChange={(e) => setListPrice(e.target.value)}
                      aria-label="Total price"
                      placeholder="Total price"
                    />
                    <button
                      type="button"
                      className={styles.btn}
                      disabled={busy || !listCardId}
                      onClick={() =>
                        void run(async () => {
                          await createAmarketListing({
                            cardId: listCardId,
                            qty: Number(listQty),
                            price: Number(listPrice),
                          });
                          await reload();
                        })
                      }
                    >
                      List
                    </button>
                  </div>
                  {listCardId && suggestedMap.get(listCardId) && (
                    <p className={styles.meta}>
                      Suggested:{" "}
                      {formatMoney(suggestedMap.get(listCardId)!.suggested)} (
                      {suggestedMap.get(listCardId)!.source === "median"
                        ? "median"
                        : "starter floor"}
                      )
                    </p>
                  )}
                </section>

                <section>
                  <h2 className={styles.sectionTitle}>Your listings</h2>
                  {myListings.length === 0 && (
                    <p className={styles.meta}>You have no active listings.</p>
                  )}
                  <div className={styles.listStack}>
                    {myListings.map((listing) => (
                      <button
                        key={listing.id}
                        type="button"
                        className={styles.listCard}
                        onClick={() => setDetail({ kind: "listing", listing })}
                      >
                        {listingHasCardArt(listing) ? (
                          <img
                            src={listing.imagePath}
                            alt={listingTitle(listing)}
                          />
                        ) : null}
                        <div className={styles.listBody}>
                          <strong className={styles.productName}>
                            {listingTitle(listing)}
                          </strong>
                          <span className={styles.productPrice}>
                            {formatMoney(listing.price)}
                          </span>
                          <span className={styles.productMeta}>
                            ×{listing.qty}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              </>
            )}

            {!detail && tab === "requests" && (
              <>
                <section className={styles.panel}>
                  <h2 className={styles.sectionTitle}>Post a bounty</h2>
                  <div className={styles.row}>
                    <select
                      className={styles.select}
                      value={bountyCardId}
                      onChange={(e) => {
                        setBountyCardId(e.target.value);
                        const sug = suggestedMap.get(e.target.value);
                        if (sug) setBountyPrice(String(sug.suggested));
                      }}
                    >
                      <option value="">Choose card</option>
                      {status.series.flatMap((s) =>
                        s.cards.map((c) => (
                          <option key={c.cardId} value={c.cardId}>
                            {c.name}
                          </option>
                        )),
                      )}
                    </select>
                    <input
                      className={styles.input}
                      inputMode="numeric"
                      value={bountyQty}
                      onChange={(e) => setBountyQty(e.target.value)}
                      aria-label="Quantity"
                    />
                    <input
                      className={styles.input}
                      inputMode="numeric"
                      value={bountyPrice}
                      onChange={(e) => setBountyPrice(e.target.value)}
                      aria-label="Total price"
                    />
                    <button
                      type="button"
                      className={styles.btn}
                      disabled={busy || !bountyCardId}
                      onClick={() =>
                        void run(async () => {
                          await createAmarketBounty({
                            cardId: bountyCardId,
                            qty: Number(bountyQty),
                            price: Number(bountyPrice),
                          });
                          await reload();
                        })
                      }
                    >
                      Post
                    </button>
                  </div>
                </section>

                <section>
                  <h2 className={styles.sectionTitle}>Bounties</h2>
                  {status.bounties.length === 0 && (
                    <p className={styles.meta}>No active bounties.</p>
                  )}
                  <div className={styles.listStack}>
                    {status.bounties.map((bounty) => (
                      <div key={bounty.id} className={styles.listCard}>
                        <img src={bounty.imagePath} alt={bounty.cardName} />
                        <div className={styles.listBody}>
                          <strong className={styles.productName}>
                            {bounty.cardName}
                          </strong>
                          <span className={styles.productPrice}>
                            {formatMoney(bounty.price)}
                          </span>
                          <span className={styles.productMeta}>
                            ×{bounty.qty} · you own {bounty.viewerOwnedQty}
                          </span>
                          <span className={styles.productMeta}>
                            Poster: <PlayerName nick={bounty.posterNick} />
                          </span>
                          <div className={styles.listActions}>
                            {bounty.mine ? (
                              <button
                                type="button"
                                className={`${styles.btn} ${styles.btnDanger}`}
                                disabled={busy}
                                onClick={() =>
                                  void run(async () => {
                                    await cancelAmarketBounty(bounty.id);
                                    await reload();
                                  })
                                }
                              >
                                Cancel
                              </button>
                            ) : (
                              <button
                                type="button"
                                className={styles.btn}
                                disabled={
                                  busy || bounty.viewerOwnedQty < bounty.qty
                                }
                                onClick={() =>
                                  void run(async () => {
                                    const next = await fillAmarketBounty(
                                      bounty.id,
                                    );
                                    setStatus(next);
                                  })
                                }
                              >
                                Fill
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </>
            )}
          </>
        )}
      </div>

      {fullscreenCard && (
        <AmarketCard3D
          name={fullscreenCard.name}
          imagePath={fullscreenCard.imagePath}
          rarity={fullscreenCard.rarity}
          onClose={() => setFullscreen(false)}
        />
      )}

    </div>
  );
}

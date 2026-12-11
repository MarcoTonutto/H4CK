import { useCallback, useEffect, useMemo, useState } from "react";
import {
  amarketCardBuyerTotal,
  type AmarketListingView,
  type AmarketPackKind,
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
  openAmarketPack,
} from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { PlayerName } from "../components/PlayerName";
import { resolveLoadPhase } from "../lib/loadState";
import { AmarketCard3D } from "./AmarketCard3D";
import {
  AmarketPackOpening,
  type PackRevealCard,
} from "./AmarketPackOpening";
import styles from "./Amarket.module.css";

interface Props {
  onClose: () => void;
}

type Tab = "store" | "collection" | "sell" | "requests";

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
  const [packOpening, setPackOpening] = useState<{
    kind: AmarketPackKind;
    cards: PackRevealCard[];
  } | null>(null);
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
        : detail.kind === "listing"
          ? {
              name: detail.listing.cardName,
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
            ["collection", "Collection"],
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
              <strong>
                {status.loginCardGrantedToday
                  ? "Daily login card claimed"
                  : "Daily login card pending"}
              </strong>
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
                        className={`${styles.productImg} ${styles.silhouette}`}
                        src={detail.imagePath}
                        alt=""
                      />
                      <div className={styles.silhouetteVeil} />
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
                          ? detail.listing.cardName
                          : detail.kind === "storeOffer"
                            ? detail.offer.cardName
                            : detail.name
                      }
                    />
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
                            ? detail.listing.cardName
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
                <h3 className={styles.subTitle}>Featured cards</h3>
                {status.storeOffers.length === 0 && (
                  <p className={styles.meta}>No featured cards this cycle.</p>
                )}
                <div className={styles.offerGrid}>
                  {status.storeOffers.map((offer) => (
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
                      </div>
                    </button>
                  ))}
                </div>

                <h3 className={styles.subTitle}>Packs</h3>
                <p className={styles.meta}>
                  Daily limits reset on the UTC game day.
                </p>
                {status.packs.map((pack) => (
                  <div key={pack.kind} className={styles.packCard}>
                    <div className={styles.packArtRow}>
                      <img
                        className={styles.packArtThumb}
                        src={
                          pack.kind === "premium"
                            ? "/amarket/packs/premium.webp"
                            : "/amarket/packs/standard.webp"
                        }
                        alt=""
                      />
                      <div className={styles.packArtCopy}>
                        <h3 className={styles.packTitle}>
                          {pack.kind === "standard" ? "Standard" : "Premium"}{" "}
                          Pack
                        </h3>
                        <p className={styles.productPrice}>
                          {formatMoney(pack.price)}
                        </p>
                        <p className={styles.productMeta}>
                          {pack.cardCount} cards / {pack.remainingToday}/
                          {pack.dailyLimit} left today
                        </p>
                        <p className={styles.productMeta}>
                          Odds {pack.rarityOdds.common}% common ·{" "}
                          {pack.rarityOdds.uncommon}% uncommon ·{" "}
                          {pack.rarityOdds.rare}% rare
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      className={styles.btn}
                      disabled={busy || pack.remainingToday <= 0}
                      onClick={() =>
                        void run(async () => {
                          const ownedBefore = new Set<string>();
                          if (status) {
                            for (const series of status.series) {
                              for (const card of series.cards) {
                                if (card.qty > 0) ownedBefore.add(card.cardId);
                              }
                            }
                          }
                          const res = await openAmarketPack(
                            pack.kind as AmarketPackKind,
                          );
                          setStatus(res.status);
                          setPackOpening({
                            kind: pack.kind as AmarketPackKind,
                            cards: res.cards.map((card) => ({
                              ...card,
                              isNew: !ownedBefore.has(card.cardId),
                            })),
                          });
                        })
                      }
                    >
                      <BusyLabel
                        busy={busy}
                        idle="Buy now"
                        pending="Opening..."
                      />
                    </button>
                  </div>
                ))}

                <h3 className={styles.subTitle}>Player listings</h3>
                {marketListings.length === 0 && (
                  <p className={styles.meta}>No player listings right now.</p>
                )}
                <div className={styles.listStack}>
                  {marketListings.map((listing) => (
                    <button
                      key={listing.id}
                      type="button"
                      className={styles.listCard}
                      onClick={() => setDetail({ kind: "listing", listing })}
                    >
                      <img src={listing.imagePath} alt={listing.cardName} />
                      <div className={styles.listBody}>
                        <strong className={styles.productName}>
                          {listing.cardName}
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
                  ))}
                </div>
              </section>
            )}

            {!detail && tab === "collection" && (
              <div>
                <h2 className={styles.sectionTitle}>Collection</h2>
                <p className={styles.meta}>
                  Complete each series to claim its one time prize. Missing
                  cards stay hidden.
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
                        {series.prizeClaimed
                          ? " · claimed"
                          : series.complete
                            ? " · ready"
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
                              className={`${styles.productImg} ${card.owned ? "" : styles.silhouette}`}
                              src={card.imagePath}
                              alt={card.owned ? card.name : ""}
                              loading="lazy"
                            />
                            {!card.owned && (
                              <div className={styles.silhouetteVeil} />
                            )}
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
                        <img src={listing.imagePath} alt={listing.cardName} />
                        <div className={styles.listBody}>
                          <strong className={styles.productName}>
                            {listing.cardName}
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

      {packOpening && (
        <AmarketPackOpening
          kind={packOpening.kind}
          cards={packOpening.cards}
          onClose={() => setPackOpening(null)}
          onOpenAnother={() => {
            setPackOpening(null);
            setTab("store");
            setDetail(null);
          }}
        />
      )}
    </div>
  );
}

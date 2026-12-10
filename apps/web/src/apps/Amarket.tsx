import { useCallback, useEffect, useMemo, useState } from "react";
import {
  amarketCardBuyerTotal,
  type AmarketListingView,
  type AmarketOpenPackResponse,
  type AmarketPackKind,
  type AmarketStatusResponse,
} from "@h4ck/shared";
import {
  buyAmarketListing,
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
import styles from "./Amarket.module.css";

interface Props {
  onClose: () => void;
}

type Tab = "album" | "packs" | "trade";

type DetailTarget =
  | { kind: "listing"; listing: AmarketListingView }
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

export function AmarketApp({ onClose }: Props) {
  const [status, setStatus] = useState<AmarketStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [tab, setTab] = useState<Tab>("album");
  const [detail, setDetail] = useState<DetailTarget>(null);
  const [reveal, setReveal] = useState<AmarketOpenPackResponse["cards"] | null>(
    null,
  );
  const [listCardId, setListCardId] = useState("");
  const [listQty, setListQty] = useState("1");
  const [listPrice, setListPrice] = useState("");
  const [bountyCardId, setBountyCardId] = useState("");
  const [bountyQty, setBountyQty] = useState("1");
  const [bountyPrice, setBountyPrice] = useState("");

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

  return (
    <div className={styles.shell} data-app="amarket">
      <header className={styles.topBar}>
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
        <button type="button" className={styles.close} onClick={onClose}>
          Close
        </button>
      </header>

      <nav className={styles.nav} aria-label="Amarket sections">
        {(
          [
            ["album", "Album"],
            ["packs", "Packs"],
            ["trade", "Trade"],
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

            {detail?.kind === "listing" && (
              <div className={styles.detail}>
                <div className={styles.backRow}>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnSecondary}`}
                    onClick={() => setDetail(null)}
                  >
                    Back to Trade
                  </button>
                </div>
                <div className={styles.detailHero}>
                  <img
                    src={detail.listing.imagePath}
                    alt={detail.listing.cardName}
                  />
                  <div className={styles.detailInfo}>
                    <h2 className={styles.detailTitle}>
                      {detail.listing.cardName}
                    </h2>
                    <span className={styles.badge}>
                      {detail.listing.rarity} · ×{detail.listing.qty}
                    </span>
                    <p className={styles.detailPrice}>
                      {formatMoney(detail.listing.price)}
                    </p>
                    <p className={styles.meta}>
                      Buyer pays{" "}
                      {formatMoney(amarketCardBuyerTotal(detail.listing.price))}{" "}
                      (includes fee)
                    </p>
                    <p className={styles.sellerLine}>
                      Sold by <PlayerName nick={detail.listing.sellerNick} />
                    </p>
                    {!liveListing && (
                      <p className={styles.meta}>
                        This listing is no longer available.
                      </p>
                    )}
                  </div>
                </div>
                <div className={styles.detailCtaBar}>
                  {detail.listing.mine || liveListing?.mine ? (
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
                  )}
                </div>
              </div>
            )}

            {detail?.kind === "albumCard" && (
              <div className={styles.detail}>
                <div className={styles.backRow}>
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnSecondary}`}
                    onClick={() => setDetail(null)}
                  >
                    Back to Album
                  </button>
                </div>
                <div className={styles.detailHero}>
                  <img src={detail.imagePath} alt={detail.name} />
                  <div className={styles.detailInfo}>
                    <h2 className={styles.detailTitle}>{detail.name}</h2>
                    <span
                      className={`${styles.badge} ${detail.owned ? styles.badgeOwned : ""}`}
                    >
                      {detail.owned ? "Owned" : "Missing"} · {detail.rarity}
                    </span>
                    <p className={styles.meta}>{detail.seriesName}</p>
                    <p className={styles.meta}>
                      Qty {detail.qty}
                      {detail.listedQty > 0
                        ? ` · listed ${detail.listedQty}`
                        : ""}
                      {detail.availableQty > 0
                        ? ` · available ${detail.availableQty}`
                        : ""}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {!detail && tab === "album" && (
              <div>
                <h2 className={styles.sectionTitle}>My Cards</h2>
                <p className={styles.meta}>
                  Complete each series to claim its one time prize.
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
                    <div className={styles.productGrid}>
                      {series.cards.map((card) => (
                        <button
                          key={card.cardId}
                          type="button"
                          className={`${styles.productCard} ${card.owned ? "" : styles.productCardMissing}`}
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
                          <img
                            className={styles.productImg}
                            src={card.imagePath}
                            alt={card.name}
                            loading="lazy"
                          />
                          <div className={styles.productBody}>
                            <span className={styles.productName}>
                              {card.name}
                            </span>
                            <span className={styles.productMeta}>
                              {card.owned
                                ? card.qty > 1
                                  ? `×${card.qty}`
                                  : "Owned"
                                : "Missing"}
                              {card.listedQty > 0
                                ? ` · listed ${card.listedQty}`
                                : ""}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}

            {!detail && tab === "packs" && (
              <section>
                <h2 className={styles.sectionTitle}>Packs</h2>
                <p className={styles.meta}>
                  Daily limits reset on the UTC game day.
                </p>
                {status.packs.map((pack) => (
                  <div key={pack.kind} className={styles.packCard}>
                    <h3 className={styles.packTitle}>
                      {pack.kind === "standard" ? "Standard" : "Premium"} Pack
                    </h3>
                    <p className={styles.productPrice}>
                      {formatMoney(pack.price)}
                    </p>
                    <p className={styles.productMeta}>
                      {pack.cardCount} cards · {pack.remainingToday}/
                      {pack.dailyLimit} left today
                    </p>
                    <button
                      type="button"
                      className={styles.btn}
                      disabled={busy || pack.remainingToday <= 0}
                      onClick={() =>
                        void run(async () => {
                          const res = await openAmarketPack(
                            pack.kind as AmarketPackKind,
                          );
                          setReveal(res.cards);
                          setStatus(res.status);
                        })
                      }
                    >
                      <BusyLabel
                        busy={busy}
                        idle="Buy now"
                        pending="Opening…"
                      />
                    </button>
                  </div>
                ))}
                {reveal && (
                  <div className={styles.panel}>
                    <h3 className={styles.subTitle}>Cards from your pack</h3>
                    <div className={styles.reveal}>
                      {reveal.map((card, i) => (
                        <div key={`${card.cardId}-${i}`} className={styles.productCard}>
                          <img
                            className={styles.productImg}
                            src={card.imagePath}
                            alt={card.name}
                          />
                          <div className={styles.productBody}>
                            <span className={styles.productName}>
                              {card.name}
                            </span>
                            <span className={styles.productMeta}>
                              {card.rarity}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            )}

            {!detail && tab === "trade" && (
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
                  <h2 className={styles.sectionTitle}>Listings</h2>
                  {status.listings.length === 0 && (
                    <p className={styles.meta}>No active listings.</p>
                  )}
                  <div className={styles.listStack}>
                    {status.listings.map((listing) => (
                      <button
                        key={listing.id}
                        type="button"
                        className={styles.listCard}
                        onClick={() =>
                          setDetail({ kind: "listing", listing })
                        }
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
                            {listing.mine ? " (you)" : ""}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>

                <section className={styles.panel} style={{ marginTop: "0.85rem" }}>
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
    </div>
  );
}

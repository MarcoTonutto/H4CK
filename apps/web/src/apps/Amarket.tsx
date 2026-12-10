import { useCallback, useEffect, useMemo, useState } from "react";
import {
  amarketCardBuyerTotal,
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

function formatMoney(n: number): string {
  return n.toLocaleString("en-US");
}

export function AmarketApp({ onClose }: Props) {
  const [status, setStatus] = useState<AmarketStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [tab, setTab] = useState<Tab>("album");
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

  const phase = resolveLoadPhase({
    loading: status == null && !loadError,
    error: loadError ? "load failed" : null,
    settled: status != null || loadError,
    isEmpty: false,
  });

  return (
    <div className={styles.shell} data-app="amarket">
      <header className={styles.header}>
        <h1 className={styles.title}>Amarket</h1>
        <button type="button" className={styles.close} onClick={onClose}>
          Close
        </button>
      </header>
      <div className={styles.tabs} role="tablist">
        {(["album", "packs", "trade"] as const).map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`${styles.tab} ${tab === id ? styles.tabActive : ""}`}
            onClick={() => setTab(id)}
          >
            {id === "album" ? "Album" : id === "packs" ? "Packs" : "Trade"}
          </button>
        ))}
      </div>
      <div className={styles.body}>
        {phase === "loading" && <LoadingBlock label="Loading Amarket" />}
        {phase === "error" && (
          <p className={styles.error}>Could not load Amarket.</p>
        )}
        {status && (
          <>
            <p className={styles.meta}>
              Money: <span className={styles.money}>{formatMoney(status.money)}</span>
              {status.loginCardGrantedToday
                ? " · Daily login card claimed"
                : " · Daily login card pending"}
            </p>
            {error && <p className={styles.error}>{error}</p>}

            {tab === "album" && (
              <div className={styles.seriesGrid}>
                {status.series.map((series) => (
                  <section key={series.seriesId} className={styles.panel}>
                    <h2>
                      {series.name}{" "}
                      <span className={styles.meta}>
                        ({series.rarity}) {series.ownedUnique}/{series.totalCards}
                      </span>
                    </h2>
                    <p className={styles.meta}>
                      Set prize {formatMoney(series.prize)}
                      {series.prizeClaimed
                        ? " · claimed"
                        : series.complete
                          ? " · ready"
                          : ""}
                    </p>
                    <div className={styles.cardGrid}>
                      {series.cards.map((card) => (
                        <div
                          key={card.cardId}
                          className={`${styles.card} ${card.owned ? "" : styles.cardMissing}`}
                        >
                          <img src={card.imagePath} alt={card.name} loading="lazy" />
                          <div className={styles.cardLabel}>
                            {card.name}
                            {card.qty > 1 && (
                              <div className={styles.dup}>×{card.qty}</div>
                            )}
                            {card.listedQty > 0 && (
                              <div className={styles.meta}>
                                listed {card.listedQty}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}

            {tab === "packs" && (
              <section className={styles.panel}>
                <h2>Packs</h2>
                <p className={styles.meta}>
                  Daily limits reset on the UTC game day.
                </p>
                {status.packs.map((pack) => (
                  <div key={pack.kind} className={styles.row}>
                    <div style={{ flex: 1 }}>
                      <strong>
                        {pack.kind === "standard" ? "Standard" : "Premium"} Pack
                      </strong>
                      <div className={styles.meta}>
                        {pack.cardCount} cards · {formatMoney(pack.price)} ·{" "}
                        {pack.remainingToday}/{pack.dailyLimit} left today
                      </div>
                    </div>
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
                      <BusyLabel busy={busy} idle="Open" pending="Opening…" />
                    </button>
                  </div>
                ))}
                {reveal && (
                  <div className={styles.reveal}>
                    {reveal.map((card, i) => (
                      <div key={`${card.cardId}-${i}`} className={styles.card}>
                        <img src={card.imagePath} alt={card.name} />
                        <div className={styles.cardLabel}>
                          {card.name}
                          <div className={styles.meta}>{card.rarity}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {tab === "trade" && (
              <>
                <section className={styles.panel}>
                  <h2>Sell a card</h2>
                  <div className={styles.row}>
                    <select
                      className={styles.input}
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

                <section className={styles.panel}>
                  <h2>Listings</h2>
                  {status.listings.length === 0 && (
                    <p className={styles.meta}>No active listings.</p>
                  )}
                  {status.listings.map((listing) => (
                    <div key={listing.id} className={styles.listItem}>
                      <img src={listing.imagePath} alt={listing.cardName} />
                      <div>
                        <strong>{listing.cardName}</strong> ×{listing.qty}
                        <div className={styles.meta}>
                          {formatMoney(listing.price)} total · buyer pays{" "}
                          {formatMoney(amarketCardBuyerTotal(listing.price))}
                        </div>
                        <div className={styles.meta}>
                          Seller: <PlayerName nick={listing.sellerNick} />
                        </div>
                      </div>
                      <div className={styles.row}>
                        {listing.mine ? (
                          <button
                            type="button"
                            className={styles.btn}
                            disabled={busy}
                            onClick={() =>
                              void run(async () => {
                                await cancelAmarketListing(listing.id);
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
                            disabled={busy}
                            onClick={() =>
                              void run(async () => {
                                const next = await buyAmarketListing(listing.id);
                                setStatus(next);
                              })
                            }
                          >
                            Buy
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </section>

                <section className={styles.panel}>
                  <h2>Post a bounty</h2>
                  <div className={styles.row}>
                    <select
                      className={styles.input}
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

                <section className={styles.panel}>
                  <h2>Bounties</h2>
                  {status.bounties.length === 0 && (
                    <p className={styles.meta}>No active bounties.</p>
                  )}
                  {status.bounties.map((bounty) => (
                    <div key={bounty.id} className={styles.listItem}>
                      <img src={bounty.imagePath} alt={bounty.cardName} />
                      <div>
                        <strong>{bounty.cardName}</strong> ×{bounty.qty}
                        <div className={styles.meta}>
                          Offers {formatMoney(bounty.price)} · you own{" "}
                          {bounty.viewerOwnedQty}
                        </div>
                        <div className={styles.meta}>
                          Poster: <PlayerName nick={bounty.posterNick} />
                        </div>
                      </div>
                      <div className={styles.row}>
                        {bounty.mine ? (
                          <button
                            type="button"
                            className={styles.btn}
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
                            disabled={busy || bounty.viewerOwnedQty < bounty.qty}
                            onClick={() =>
                              void run(async () => {
                                const next = await fillAmarketBounty(bounty.id);
                                setStatus(next);
                              })
                            }
                          >
                            Fill
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </section>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

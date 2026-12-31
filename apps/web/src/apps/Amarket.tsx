import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type AmarketShopOfferView,
  type AmarketShopStatusResponse,
} from "@h4ck/shared";
import { buyAmarketShopSku, fetchAmarketShop } from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./Amarket.module.css";
import { formatMoney } from "../lib/formatMoney";
import { ServerPart } from "./BbmInventoryIcons";

interface Props {
  onClose: () => void;
}

type ShopTab = "all" | "cards" | "parts" | "viruses";


function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function offerTone(offer: AmarketShopOfferView): string {
  if (offer.category === "virus") return "virus";
  if (offer.category === "component") return "part";
  return offer.rarity ?? "card";
}

export function AmarketApp({ onClose }: Props) {
  const [status, setStatus] = useState<AmarketShopStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busySku, setBusySku] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [tab, setTab] = useState<ShopTab>("all");
  const [nowMs, setNowMs] = useState(() => Date.now());

  const reload = useCallback(async () => {
    setLoadError(false);
    try {
      const next = await fetchAmarketShop();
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

  const offers = useMemo(() => {
    const all = status?.offers ?? [];
    if (tab === "cards") return all.filter((row) => row.category === "card");
    if (tab === "parts") return all.filter((row) => row.category === "component");
    if (tab === "viruses") return all.filter((row) => row.category === "virus");
    return all;
  }, [status, tab]);

  const weekCounts = useMemo(() => {
    const all = status?.offers ?? [];
    return {
      cards: all.filter((row) => row.category === "card").length,
      parts: all.filter((row) => row.category === "component").length,
      viruses: all.filter((row) => row.category === "virus").length,
    };
  }, [status]);

  const phase = resolveLoadPhase({
    loading: status === null && !loadError,
    error: loadError ? "Could not load Amarket." : null,
    settled: status !== null || loadError,
    isEmpty: false,
  });

  const restockMs = status
    ? Math.max(0, Date.parse(`${status.nextRestockOnUtc}T00:00:00.000Z`) - nowMs)
    : 0;

  async function onBuy(offer: AmarketShopOfferView) {
    if (busySku) return;
    setBusySku(offer.sku);
    setError(null);
    try {
      const next = await buyAmarketShopSku(offer.sku);
      setStatus(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Buy failed");
      await reload();
    } finally {
      setBusySku(null);
    }
  }

  return (
    <div className={styles.shell} data-app="amarket">
      <header className={styles.topBar}>
        <h1 className={styles.logo}>
          Ama<span className={styles.logoMark}>rket</span>
        </h1>
        <div className={styles.balance}>
          <span className={styles.balanceLabel}>Money</span>
          <span className={styles.balanceValue}>
            {status ? formatMoney(status.money) : "…"}
          </span>
        </div>
        <button type="button" className={styles.close} onClick={onClose}>
          Close
        </button>
      </header>

      <nav className={styles.nav} aria-label="Amarket sections">
        {(
          [
            ["all", "All deals"],
            ["cards", "Cards"],
            ["parts", "Parts"],
            ["viruses", "Viruses"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`${styles.navBtn} ${tab === id ? styles.navBtnActive : ""}`}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>

      <main className={styles.body}>
        {phase === "loading" && <LoadingBlock label="Loading Amarket" />}
        {loadError ? (
          <p className={styles.error}>Could not load Amarket.</p>
        ) : null}
        {error ? <p className={styles.error}>{error}</p> : null}

        {status && !status.installed ? (
          <section className={styles.panel}>
            <p>Amarket is free. Get it from Store, then come back for the deals.</p>
          </section>
        ) : null}

        {status?.installed ? (
          <>
            <section className={`${styles.panel} ${styles.dealBanner}`}>
              <strong>Weekly deals</strong>
              <p className={styles.meta}>
                This week: {weekCounts.cards} cards, {weekCounts.parts} parts,
                and {weekCounts.viruses} virus types. Shared stock from
                players connected in the last 7 days. First buyer takes the
                piece. Restock in {formatCountdown(restockMs)}.
              </p>
              <p className={styles.meta}>
                Keep items in BigBlackMarket. Cards, parts, and viruses land
                there after you buy.
              </p>
            </section>
            {offers.length === 0 ? (
              <p className={styles.meta}>Nothing left in this aisle this week.</p>
            ) : (
              <div className={styles.productGrid}>
                {offers.map((offer) => {
                  const soldOut = offer.remaining < 1;
                  const tooPoor = status.money < offer.price;
                  return (
                    <article
                      key={offer.sku}
                      className={styles.productCard}
                      data-tone={offerTone(offer)}
                      data-testid={`amarket-offer-${offer.sku}`}
                    >
                      {offer.imagePath ? (
                        <div className={styles.productImgWrap}>
                          <img
                            className={styles.productImg}
                            src={offer.imagePath}
                            alt={offer.name}
                          />
                        </div>
                      ) : offer.category === "component" &&
                        offer.componentKind &&
                        offer.componentLevel ? (
                        <div
                          className={styles.partArt}
                          data-tone="part"
                        >
                          <ServerPart
                            kind={offer.componentKind}
                            level={offer.componentLevel}
                            size="store"
                          />
                        </div>
                      ) : (
                        <div
                          className={styles.partArt}
                          data-tone={offerTone(offer)}
                        >
                          {offer.category === "virus" ? "Virus" : "Part"}
                        </div>
                      )}
                      <div className={styles.productBody}>
                        <span className={styles.badge}>
                          {offer.category === "card"
                            ? offer.rarity
                            : offer.category}
                        </span>
                        <strong className={styles.productName}>
                          {offer.name}
                        </strong>
                        <p className={styles.productPrice}>
                          {formatMoney(offer.price)}
                        </p>
                        <p className={styles.productMeta}>
                          {offer.remaining} of {offer.stock} left
                        </p>
                        <button
                          type="button"
                          className={styles.btn}
                          disabled={
                            soldOut || tooPoor || busySku !== null
                          }
                          onClick={() => void onBuy(offer)}
                        >
                          <BusyLabel
                            busy={busySku === offer.sku}
                            idle={soldOut ? "Sold out" : "Buy"}
                            pending="Buying…"
                          />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        ) : null}
      </main>
    </div>
  );
}

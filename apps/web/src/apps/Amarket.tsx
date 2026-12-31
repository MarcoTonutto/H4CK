import { useCallback, useEffect, useMemo, useState } from "react";
import {
  isVirusTypeId,
  type AmarketShopOfferView,
  type AmarketShopStatusResponse,
} from "@h4ck/shared";
import { buyAmarketShopSku, fetchAmarketShop } from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./Amarket.module.css";
import { formatMoney } from "../lib/formatMoney";
import { ServerPart, VirusUsb } from "./BbmInventoryIcons";
import { VanitySpecialModel } from "./VanitySpecialModel";

interface Props {
  onClose: () => void;
}

type ShopTab = "all" | "cards" | "parts" | "viruses" | "specials";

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
  if (offer.category === "special") return "special";
  return offer.rarity ?? "card";
}

function offerBadge(offer: AmarketShopOfferView): string {
  if (offer.category === "card") {
    return offer.rarity === "ultra" ? "ultra rare" : (offer.rarity ?? "card");
  }
  if (offer.category === "special") return "super rare";
  return offer.category;
}

function OfferArt({
  offer,
  size,
}: {
  offer: AmarketShopOfferView;
  size: "store" | "detail";
}) {
  if (offer.category === "virus" && offer.virusType && isVirusTypeId(offer.virusType)) {
    return (
      <div className={styles.partArt} data-tone="virus" data-size={size}>
        <VirusUsb virusType={offer.virusType} size={size} />
      </div>
    );
  }
  if (
    offer.category === "component" &&
    offer.componentKind &&
    offer.componentLevel
  ) {
    return (
      <div className={styles.partArt} data-tone="part" data-size={size}>
        <ServerPart
          kind={offer.componentKind}
          level={offer.componentLevel}
          size={size}
        />
      </div>
    );
  }
  if (
    offer.category === "special" &&
    offer.assetPath &&
    offer.imagePath &&
    offer.media
  ) {
    return (
      <div className={styles.partArt} data-tone="special" data-size={size}>
        <VanitySpecialModel
          assetPath={offer.assetPath}
          previewPath={offer.imagePath}
          media={offer.media}
          size={size}
        />
      </div>
    );
  }
  if (offer.imagePath) {
    return (
      <div className={styles.productImgWrap} data-size={size}>
        <img className={styles.productImg} src={offer.imagePath} alt={offer.name} />
      </div>
    );
  }
  return (
    <div className={styles.partArt} data-tone={offerTone(offer)} data-size={size}>
      {offer.category === "virus" ? "Virus" : "Part"}
    </div>
  );
}

export function AmarketApp({ onClose }: Props) {
  const [status, setStatus] = useState<AmarketShopStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busySku, setBusySku] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [tab, setTab] = useState<ShopTab>("all");
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [selectedSku, setSelectedSku] = useState<string | null>(null);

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
    if (tab === "specials") {
      return all.filter((row) => row.category === "special");
    }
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

  const selectedOffer =
    selectedSku == null
      ? null
      : ((status?.offers ?? []).find((row) => row.sku === selectedSku) ?? null);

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
            ["specials", "Specials"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`${styles.navBtn} ${tab === id ? styles.navBtnActive : ""}`}
            onClick={() => {
              setTab(id);
              setSelectedSku(null);
            }}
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

        {status?.installed && selectedOffer ? (
          <section
            className={styles.detail}
            data-testid={`amarket-detail-${selectedOffer.sku}`}
          >
            <div className={styles.backRow}>
              <button
                type="button"
                className={styles.btnSecondary}
                onClick={() => setSelectedSku(null)}
              >
                Back to deals
              </button>
            </div>
            <div className={styles.detailHero}>
              <OfferArt offer={selectedOffer} size="detail" />
              <div className={styles.detailInfo}>
                <span className={styles.badge}>{offerBadge(selectedOffer)}</span>
                <h2 className={styles.detailTitle}>{selectedOffer.name}</h2>
                <p className={styles.detailPrice}>
                  {formatMoney(selectedOffer.price)}
                </p>
                <p className={styles.meta}>
                  {selectedOffer.remaining} of {selectedOffer.stock} left
                </p>
              </div>
            </div>
            <div className={styles.detailCtaBar}>
              <button
                type="button"
                className={styles.btn}
                disabled={
                  selectedOffer.remaining < 1 ||
                  status.money < selectedOffer.price ||
                  busySku !== null
                }
                onClick={() => void onBuy(selectedOffer)}
              >
                <BusyLabel
                  busy={busySku === selectedOffer.sku}
                  idle={selectedOffer.remaining < 1 ? "Sold out" : "Buy"}
                  pending="Buying…"
                />
              </button>
            </div>
          </section>
        ) : null}

        {status?.installed && !selectedOffer ? (
          <>
            <section className={`${styles.panel} ${styles.dealBanner}`}>
              <strong>Daily deals</strong>
              <p className={styles.meta}>
                Today: {weekCounts.cards} cards, {weekCounts.parts} parts,
                and {weekCounts.viruses} virus types. Shared stock from
                players connected in the last 7 days. First buyer takes the
                piece. Restock in {formatCountdown(restockMs)}.
              </p>
              <p className={styles.meta}>
                Keep items in BigBlackMarket. Cards, parts, viruses, and special
                items land there after you buy.
              </p>
            </section>
            {offers.length === 0 ? (
              <p className={styles.meta}>Nothing left in this aisle today.</p>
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
                      <button
                        type="button"
                        className={styles.productOpen}
                        onClick={() => setSelectedSku(offer.sku)}
                      >
                        <OfferArt offer={offer} size="store" />
                        <div className={styles.productBody}>
                          <span className={styles.badge}>{offerBadge(offer)}</span>
                          <strong className={styles.productName}>
                            {offer.name}
                          </strong>
                          <p className={styles.productPrice}>
                            {formatMoney(offer.price)}
                          </p>
                          <p className={styles.productMeta}>
                            {offer.remaining} of {offer.stock} left
                          </p>
                        </div>
                      </button>
                      <div className={styles.productBuy}>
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

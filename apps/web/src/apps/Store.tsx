import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  STORE_APP_PAGES,
  type StoreCatalogId,
  type StoreStatusResponse,
} from "@h4ck/shared";
import { fetchStore, installApp } from "../api/client";
import { BusyLabel, Skeleton } from "../components/Loading";
import {
  appIconSrc,
  getAppIconCacheVersion,
  subscribeAppIconCache,
} from "../lib/appIcons";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./Store.module.css";

interface Props {
  onClose: () => void;
  onInstalled?: () => void;
  onOpenApp?: (appId: StoreCatalogId) => void;
}

type FeaturedTheme = "midnight" | "ocean" | "ember" | "mint" | "violet";

interface FeaturedSlide {
  id: string;
  eyebrow: string;
  title: string;
  copy: string;
  theme: FeaturedTheme;
  appId?: StoreCatalogId;
  artLabel: string;
}

const FEATURED: FeaturedSlide[] = [
  {
    id: "essentials",
    eyebrow: "GET STARTED",
    title: "Build your OS",
    copy: "Start with WorkWorkWork for a daily job, then ServerHub and H4CK.",
    theme: "ocean",
    artLabel: "OS",
  },
  {
    id: "h4ck",
    eyebrow: "APP OF THE DAY",
    title: "H4CK",
    copy: "Steal data from targets, or scam them for money.",
    theme: "ember",
    appId: "h4ck",
    artLabel: "H4",
  },
  {
    id: "serverhub",
    eyebrow: "FEATURED",
    title: "ServerHub",
    copy: "Grow Disk space, speed up hacks, and back up data.",
    theme: "mint",
    appId: "serverhub",
    artLabel: "SH",
  },
  {
    id: "bitch",
    eyebrow: "PRIVACY",
    title: "B.I.T.C.H.",
    copy: "Find who holds your data and remove those copies.",
    theme: "midnight",
    appId: "bitch",
    artLabel: "BT",
  },
  {
    id: "aiagents",
    eyebrow: "MID-GAME",
    title: "DataCrawlers",
    copy: "Crawlers steal data on easy targets while you do other work.",
    theme: "mint",
    appId: "aiagents",
    artLabel: "DC",
  },
  {
    id: "bbm",
    eyebrow: "EDITORS' CHOICE",
    title: "BigBlackMarket",
    copy: "Trade data, cards, and viruses from one inventory.",
    theme: "midnight",
    appId: "bigblackmarket",
    artLabel: "BM",
  },
  {
    id: "entre",
    eyebrow: "NEW",
    title: "Entrepeniour",
    copy: "Found your company and manage your team.",
    theme: "ember",
    appId: "entrepeniour",
    artLabel: "EP",
  },
  {
    id: "news",
    eyebrow: "WORLD DESK",
    title: "GlobalNews23",
    copy: "Read the world: nations, products, and friends.",
    theme: "violet",
    appId: "globalnews23",
    artLabel: "GN",
  },
];

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function catalogPriceLabel(item: {
  locked: boolean;
  priceNow: number;
  listing: { price: number; free: boolean };
}): string {
  if (item.locked) return "Locked";
  if (item.listing.free || item.priceNow === 0) return "Free";
  return formatMoney(item.priceNow);
}

function catalogActionIdle(item: {
  locked: boolean;
  priceNow: number;
  listing: { price: number; free: boolean };
}): string {
  if (item.locked) return "Locked";
  if (item.listing.free || item.priceNow === 0) return "Get";
  return formatMoney(item.priceNow);
}

function catalogDetailAction(item: {
  locked: boolean;
  priceNow: number;
  listing: { price: number; free: boolean };
}): string {
  if (item.locked) return "Locked";
  if (item.listing.free || item.priceNow === 0) return "Get";
  return "Buy";
}

/**
 * Centers a card by scrolling only the carousel. scrollIntoView would also
 * scroll the Store vertically and pull the player back to the top.
 */
function centerCarouselCard(root: HTMLElement, card: HTMLElement) {
  const rootBox = root.getBoundingClientRect();
  const cardBox = card.getBoundingClientRect();
  const offset =
    cardBox.left + cardBox.width / 2 - (rootBox.left + rootBox.width / 2);
  root.scrollTo({ left: root.scrollLeft + offset, behavior: "smooth" });
}

type StoreListScreen = "home" | "see-all-free" | "see-all-paid";
type StoreScreen = StoreListScreen | "detail";

function CatalogIcon({
  id,
  className,
}: {
  id: StoreCatalogId;
  className: string;
}) {
  useSyncExternalStore(
    subscribeAppIconCache,
    getAppIconCacheVersion,
    getAppIconCacheVersion,
  );
  return (
    <img
      className={className}
      src={appIconSrc(id)}
      alt=""
      width={128}
      height={128}
      data-app={id}
      aria-hidden="true"
      decoding="async"
      loading="eager"
      draggable={false}
    />
  );
}

export function StoreApp({ onClose, onInstalled, onOpenApp }: Props) {
  const [data, setData] = useState<StoreStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [screen, setScreen] = useState<StoreScreen>("home");
  const [detailId, setDetailId] = useState<StoreCatalogId | null>(null);
  const [detailBack, setDetailBack] = useState<StoreListScreen>("home");
  const shellRef = useRef<HTMLDivElement | null>(null);
  const [activeSlide, setActiveSlide] = useState(0);
  const carouselRef = useRef<HTMLDivElement | null>(null);
  const activeSlideRef = useRef(0);
  const autoAdvanceRef = useRef<number | null>(null);
  const resumeTimerRef = useRef<number | null>(null);
  const userPausedRef = useRef(false);

  const reload = useCallback(async () => {
    const status = await fetchStore();
    setData(status);
  }, []);

  const clearAutoAdvance = useCallback(() => {
    if (autoAdvanceRef.current != null) {
      window.clearInterval(autoAdvanceRef.current);
      autoAdvanceRef.current = null;
    }
  }, []);

  const startAutoAdvance = useCallback(() => {
    const root = carouselRef.current;
    if (!root || FEATURED.length < 2 || userPausedRef.current) return;

    const preferReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (preferReduced) return;

    clearAutoAdvance();
    autoAdvanceRef.current = window.setInterval(() => {
      if (userPausedRef.current) return;
      const next = (activeSlideRef.current + 1) % FEATURED.length;
      activeSlideRef.current = next;
      setActiveSlide(next);
      const card = root.children[next] as HTMLElement | undefined;
      if (card) centerCarouselCard(root, card);
    }, 5200);
  }, [clearAutoAdvance]);

  const pauseAutoAdvance = useCallback(() => {
    userPausedRef.current = true;
    clearAutoAdvance();
    if (resumeTimerRef.current != null) {
      window.clearTimeout(resumeTimerRef.current);
    }
    resumeTimerRef.current = window.setTimeout(() => {
      userPausedRef.current = false;
      startAutoAdvance();
    }, 8000);
  }, [clearAutoAdvance, startAutoAdvance]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    reload()
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load Store");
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
    activeSlideRef.current = activeSlide;
  }, [activeSlide]);

  useEffect(() => {
    shellRef.current?.scrollTo({ top: 0 });
  }, [screen, detailId]);

  useEffect(() => {
    const root = carouselRef.current;
    if (!root) return;

    const onScroll = () => {
      const cards = Array.from(root.children) as HTMLElement[];
      if (cards.length === 0) return;
      const mid = root.scrollLeft + root.clientWidth / 2;
      let best = 0;
      let bestDist = Number.POSITIVE_INFINITY;
      cards.forEach((card, index) => {
        const center = card.offsetLeft + card.clientWidth / 2;
        const dist = Math.abs(center - mid);
        if (dist < bestDist) {
          bestDist = dist;
          best = index;
        }
      });
      setActiveSlide(best);
    };

    const onInteract = () => {
      pauseAutoAdvance();
    };

    root.addEventListener("scroll", onScroll, { passive: true });
    root.addEventListener("pointerdown", onInteract, { passive: true });
    root.addEventListener("touchstart", onInteract, { passive: true });
    root.addEventListener("wheel", onInteract, { passive: true });
    startAutoAdvance();

    return () => {
      root.removeEventListener("scroll", onScroll);
      root.removeEventListener("pointerdown", onInteract);
      root.removeEventListener("touchstart", onInteract);
      root.removeEventListener("wheel", onInteract);
      clearAutoAdvance();
      if (resumeTimerRef.current != null) {
        window.clearTimeout(resumeTimerRef.current);
      }
    };
  }, [clearAutoAdvance, pauseAutoAdvance, startAutoAdvance]);

  function isBusy(appId: string): boolean {
    return busyIds.has(appId);
  }

  async function onInstall(appId: string) {
    if (isBusy(appId)) return;
    const catalogRow = data?.catalog.find((c) => c.listing.id === appId);
    if (catalogRow?.locked) return;
    setBusyIds((prev) => {
      const next = new Set(prev);
      next.add(appId);
      return next;
    });
    setError(null);
    try {
      await installApp(appId);
      await reload();
      onInstalled?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Install failed");
    } finally {
      setBusyIds((prev) => {
        const next = new Set(prev);
        next.delete(appId);
        return next;
      });
    }
  }

  function goToSlide(index: number) {
    pauseAutoAdvance();
    const root = carouselRef.current;
    if (!root) return;

    const target =
      ((index % FEATURED.length) + FEATURED.length) % FEATURED.length;
    activeSlideRef.current = target;
    setActiveSlide(target);

    const card = root.children[target] as HTMLElement | undefined;
    if (!card) return;

    centerCarouselCard(root, card);
  }

  function stepSlide(delta: number) {
    goToSlide(activeSlideRef.current + delta);
  }

  function catalogItem(appId: StoreCatalogId | undefined) {
    if (!appId || !data) return null;
    return data.catalog.find((row) => row.listing.id === appId) ?? null;
  }

  function openDetail(appId: StoreCatalogId, back: StoreListScreen) {
    setDetailId(appId);
    setDetailBack(back);
    setScreen("detail");
  }

  function closeDetail() {
    setScreen(detailBack);
    setDetailId(null);
  }

  const freeItems = (data?.catalog ?? []).filter((item) => item.listing.free);
  const paidItems = (data?.catalog ?? []).filter((item) => !item.listing.free);
  const catalogPhase = resolveLoadPhase({
    loading,
    error,
    settled: data !== null,
    isEmpty: data !== null && data.catalog.length === 0,
  });

  if (screen === "detail" && detailId) {
    const item = catalogItem(detailId);
    const page = STORE_APP_PAGES[detailId];
    const busy = item ? isBusy(item.listing.id) : false;
    const paid = item ? item.listing.price > 0 && item.priceNow > 0 : false;
    return (
      <div
        ref={shellRef}
        className={styles.shell}
        data-app="store"
        role="dialog"
        aria-modal="true"
      >
        <header className={styles.header}>
          <button
            type="button"
            className={styles.back}
            onClick={closeDetail}
          >
            ‹ Apps
          </button>
          <h1 className={styles.detailBrand}>Store</h1>
        </header>
        <main className={styles.main}>
          {error ? <p className={styles.error}>{error}</p> : null}
          {!item ? (
            <p className={styles.muted}>Loading this app…</p>
          ) : (
            <article className={styles.detail} aria-labelledby="store-detail-name">
              <div className={styles.detailHero}>
                <CatalogIcon id={item.listing.id} className={styles.detailIcon} />
                <div className={styles.detailHeroText}>
                  <h2 id="store-detail-name" className={styles.detailName}>
                    {item.listing.name}
                  </h2>
                  <p className={styles.detailSub}>{page.subtitle}</p>
                  <p className={styles.detailPrice}>
                    {catalogPriceLabel(item)}
                    {!item.locked &&
                    item.priceNow !== item.listing.price &&
                    item.listing.price > 0
                      ? ` (was ${formatMoney(item.listing.price)})`
                      : ""}
                  </p>
                </div>
                <div className={styles.detailAction}>
                  {item.installed ? (
                    <button
                      type="button"
                      className={styles.installed}
                      onClick={() => onOpenApp?.(item.listing.id)}
                    >
                      OPEN
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={
                        item.locked
                          ? styles.installed
                          : paid
                            ? styles.buy
                            : styles.get
                      }
                      disabled={busy || item.locked}
                      aria-busy={busy}
                      title={
                        item.locked
                          ? "Gambero unlocks this app later"
                          : undefined
                      }
                      onClick={() => void onInstall(item.listing.id)}
                    >
                      <BusyLabel
                        busy={busy}
                        idle={catalogDetailAction(item)}
                        pending="…"
                      />
                    </button>
                  )}
                </div>
              </div>

              <section className={styles.shots} aria-label="Screenshots">
                <div className={styles.shotRow}>
                  {page.screenshots.map((shot) => (
                    <img
                      key={shot.src}
                      className={styles.shot}
                      src={shot.src}
                      alt={shot.alt}
                      width={390}
                      height={844}
                      loading="eager"
                      decoding="async"
                    />
                  ))}
                </div>
              </section>

              <section className={styles.about} aria-labelledby="store-detail-about">
                <h3 id="store-detail-about" className={styles.aboutTitle}>
                  About this app
                </h3>
                {page.about.map((paragraph) => (
                  <p key={paragraph} className={styles.aboutCopy}>
                    {paragraph}
                  </p>
                ))}
              </section>
            </article>
          )}
        </main>
      </div>
    );
  }

  if (screen === "see-all-free" || screen === "see-all-paid") {
    const paidView = screen === "see-all-paid";
    const items = paidView ? paidItems : freeItems;
    return (
      <div
        ref={shellRef}
        className={styles.shell}
        data-app="store"
        role="dialog"
        aria-modal="true"
      >
        <header className={styles.header}>
          <button
            type="button"
            className={styles.back}
            onClick={() => setScreen("home")}
          >
            ‹ Apps
          </button>
          <h1 className={styles.brand}>{paidView ? "Top Paid" : "Top Free"}</h1>
        </header>
        <main className={styles.main}>
          {error ? <p className={styles.error}>{error}</p> : null}
          <section className={styles.shelf} aria-label={paidView ? "All paid" : "All free"}>
            {catalogPhase === "loading" || catalogPhase === "idle" ? (
              <Skeleton lines={5} tone="row" />
            ) : null}
            {catalogPhase === "ready" || catalogPhase === "empty" ? (
              <ul className={styles.list}>
                {items.map((item, index, arr) => {
                  const busy = isBusy(item.listing.id);
                  return (
                    <li
                      key={item.listing.id}
                      className={styles.row}
                      data-last={index === arr.length - 1 ? "true" : "false"}
                      data-paid={paidView ? "true" : undefined}
                    >
                      <button
                        type="button"
                        className={styles.rowOpen}
                        onClick={() =>
                          openDetail(
                            item.listing.id,
                            paidView ? "see-all-paid" : "see-all-free",
                          )
                        }
                      >
                        <CatalogIcon
                          id={item.listing.id}
                          className={styles.icon}
                        />
                        <div className={styles.rowBody}>
                          <h3 className={styles.rowName}>{item.listing.name}</h3>
                          <p className={styles.rowBlurb}>{item.listing.blurb}</p>
                          {paidView ? (
                            <p className={styles.rowPrice}>
                              {catalogPriceLabel(item)}
                              {!item.locked &&
                              item.priceNow !== item.listing.price &&
                              item.listing.price > 0
                                ? ` (was ${formatMoney(item.listing.price)})`
                                : ""}
                            </p>
                          ) : null}
                        </div>
                      </button>
                      <div className={styles.rowAction}>
                        {item.installed ? (
                          <button
                            type="button"
                            className={styles.installed}
                            onClick={() => onOpenApp?.(item.listing.id)}
                          >
                            OPEN
                          </button>
                        ) : (
                          <button
                            type="button"
                            className={
                              item.locked
                                ? styles.installed
                                : paidView && item.priceNow > 0
                                  ? styles.buy
                                  : styles.get
                            }
                            disabled={busy || item.locked}
                            aria-busy={busy}
                            title={
                              item.locked
                                ? "Gambero unlocks this app later"
                                : undefined
                            }
                            onClick={() => void onInstall(item.listing.id)}
                          >
                            <BusyLabel
                              busy={busy}
                              idle={catalogActionIdle(item)}
                              pending="…"
                            />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </section>
        </main>
      </div>
    );
  }

  return (
    <div
      ref={shellRef}
      className={styles.shell}
      data-app="store"
      role="dialog"
      aria-modal="true"
    >
      <header className={styles.header}>
        <button
          type="button"
          className={styles.back}
          onClick={onClose}
          aria-label="Home"
        >
          ‹ Home
        </button>
        <div className={styles.brandBlock}>
          <h1 className={styles.brand}>Apps</h1>
          <p className={styles.tagline}>Buy apps to unlock new tools.</p>
        </div>
      </header>

      <main className={styles.main}>
        <section className={styles.featured} aria-label="Featured">
          <div className={styles.carouselFrame}>
            <button
              type="button"
              className={styles.carouselArrow}
              data-dir="prev"
              aria-label="Previous featured"
              onPointerDown={(event) => {
                event.stopPropagation();
                pauseAutoAdvance();
              }}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                stepSlide(-1);
              }}
            >
              ‹
            </button>
            <div
              ref={carouselRef}
              className={styles.carousel}
              tabIndex={0}
              aria-roledescription="carousel"
            >
              {FEATURED.map((slide, index) => {
                const item = catalogItem(slide.appId);
                const paid = item ? item.listing.price > 0 : false;
                const busy = item ? isBusy(item.listing.id) : false;
                return (
                  <article
                    key={slide.id}
                    className={styles.featureCard}
                    data-theme={slide.theme}
                    aria-label={`${slide.eyebrow}: ${slide.title}`}
                    aria-hidden={index !== activeSlide}
                  >
                    <div className={styles.featureArt} aria-hidden="true">
                      <span className={styles.featureArtMark}>{slide.artLabel}</span>
                      <span className={styles.featureArtGlow} />
                      <span className={styles.featureArtGrid} />
                    </div>
                    <div className={styles.featureBody}>
                      {slide.appId ? (
                        <button
                          type="button"
                          className={styles.featureOpen}
                          onClick={() => openDetail(slide.appId!, "home")}
                        >
                          <p className={styles.featureEyebrow}>{slide.eyebrow}</p>
                          <h2 className={styles.featureTitle}>{slide.title}</h2>
                          <p className={styles.featureCopy}>{slide.copy}</p>
                        </button>
                      ) : (
                        <>
                          <p className={styles.featureEyebrow}>{slide.eyebrow}</p>
                          <h2 className={styles.featureTitle}>{slide.title}</h2>
                          <p className={styles.featureCopy}>{slide.copy}</p>
                        </>
                      )}
                      {item ? (
                        <div className={styles.featureCtaRow}>
                          <CatalogIcon
                            id={item.listing.id}
                            className={styles.miniIcon}
                          />
                          <div className={styles.miniMeta}>
                            <span className={styles.miniName}>
                              {item.listing.name}
                            </span>
                            <span className={styles.miniSub}>
                              {catalogPriceLabel(item)}
                            </span>
                          </div>
                          {item.installed ? (
                            <button
                              type="button"
                              className={styles.installed}
                              onClick={() => onOpenApp?.(item.listing.id)}
                            >
                              OPEN
                            </button>
                          ) : (
                            <button
                              type="button"
                              className={
                                item.locked
                                  ? styles.installed
                                  : paid && item.priceNow > 0
                                    ? styles.buy
                                    : styles.get
                              }
                              disabled={busy || item.locked}
                              aria-busy={busy}
                              title={
                                item.locked
                                  ? "Gambero unlocks this app later"
                                  : undefined
                              }
                              onClick={() => void onInstall(item.listing.id)}
                            >
                              <BusyLabel
                                busy={busy}
                                idle={catalogActionIdle(item)}
                                pending="…"
                              />
                            </button>
                          )}
                        </div>
                      ) : catalogPhase === "loading" ||
                        catalogPhase === "idle" ? (
                        <p className={styles.featureHint}>Loading…</p>
                      ) : (
                        <p className={styles.featureHint}>
                          Scroll the catalog below
                        </p>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
            <button
              type="button"
              className={styles.carouselArrow}
              data-dir="next"
              aria-label="Next featured"
              onPointerDown={(event) => {
                event.stopPropagation();
                pauseAutoAdvance();
              }}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                stepSlide(1);
              }}
            >
              ›
            </button>
          </div>
          <div className={styles.dots} role="tablist" aria-label="Featured slides">
            {FEATURED.map((slide, index) => (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={index === activeSlide}
                className={styles.dot}
                data-active={index === activeSlide ? "true" : "false"}
                onClick={() => goToSlide(index)}
                aria-label={`Show slide ${index + 1}`}
              />
            ))}
          </div>
        </section>

        {error ? <p className={styles.error}>{error}</p> : null}
        {data?.accountantDiscount ? (
          <p className={styles.perk}>
            Accountant job perk: −3% on paid Store installs.
          </p>
        ) : null}

        <section className={styles.shelf} aria-label="Top free and paid">
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>Top Free</h2>
            <button
              type="button"
              className={styles.sectionLink}
              onClick={() => setScreen("see-all-free")}
            >
              See All
            </button>
          </div>

          {catalogPhase === "loading" || catalogPhase === "idle" ? (
            <Skeleton lines={4} tone="row" />
          ) : (
            <ul className={styles.list}>
              {freeItems.map((item, index, arr) => (
                <li
                  key={item.listing.id}
                  className={styles.row}
                  data-last={index === arr.length - 1 ? "true" : "false"}
                >
                  <button
                    type="button"
                    className={styles.rowOpen}
                    onClick={() => openDetail(item.listing.id, "home")}
                  >
                    <CatalogIcon
                      id={item.listing.id}
                      className={styles.icon}
                    />
                    <div className={styles.rowBody}>
                      <h3 className={styles.rowName}>{item.listing.name}</h3>
                      <p className={styles.rowBlurb}>{item.listing.blurb}</p>
                    </div>
                  </button>
                  <div className={styles.rowAction}>
                    {item.installed ? (
                      <button
                        type="button"
                        className={styles.installed}
                        onClick={() => onOpenApp?.(item.listing.id)}
                      >
                        OPEN
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={styles.get}
                        disabled={isBusy(item.listing.id) || item.locked}
                        aria-busy={isBusy(item.listing.id)}
                        title={
                          item.locked
                            ? "Gambero unlocks this app later"
                            : undefined
                        }
                        onClick={() => void onInstall(item.listing.id)}
                      >
                        <BusyLabel
                          busy={isBusy(item.listing.id)}
                          idle={catalogActionIdle(item)}
                          pending="…"
                        />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={styles.shelf} aria-label="Paid apps">
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle}>Top Paid</h2>
            <button
              type="button"
              className={styles.sectionLink}
              onClick={() => setScreen("see-all-paid")}
            >
              See All
            </button>
          </div>
          {catalogPhase === "loading" || catalogPhase === "idle" ? (
            <Skeleton lines={3} tone="row" />
          ) : (
            <ul className={styles.list}>
              {paidItems.map((item, index, arr) => (
                <li
                  key={item.listing.id}
                  className={styles.row}
                  data-last={index === arr.length - 1 ? "true" : "false"}
                  data-paid="true"
                >
                  <button
                    type="button"
                    className={styles.rowOpen}
                    onClick={() => openDetail(item.listing.id, "home")}
                  >
                    <CatalogIcon
                      id={item.listing.id}
                      className={styles.icon}
                    />
                    <div className={styles.rowBody}>
                      <h3 className={styles.rowName}>{item.listing.name}</h3>
                      <p className={styles.rowBlurb}>{item.listing.blurb}</p>
                      <p className={styles.rowPrice}>
                        {catalogPriceLabel(item)}
                        {!item.locked &&
                        item.priceNow !== item.listing.price &&
                        item.listing.price > 0
                          ? ` (was ${formatMoney(item.listing.price)})`
                          : ""}
                      </p>
                    </div>
                  </button>
                  <div className={styles.rowAction}>
                    {item.installed ? (
                      <button
                        type="button"
                        className={styles.installed}
                        onClick={() => onOpenApp?.(item.listing.id)}
                      >
                        OPEN
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={
                          item.locked
                            ? styles.installed
                            : item.priceNow > 0
                              ? styles.buy
                              : styles.get
                        }
                        disabled={isBusy(item.listing.id) || item.locked}
                        aria-busy={isBusy(item.listing.id)}
                        title={
                          item.locked
                            ? "Gambero unlocks this app later"
                            : undefined
                        }
                        onClick={() => void onInstall(item.listing.id)}
                      >
                        <BusyLabel
                          busy={isBusy(item.listing.id)}
                          idle={catalogActionIdle(item)}
                          pending="…"
                        />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {data ? (
          <p className={styles.memory}>
            Disk {data.memory.used}/{data.memory.cap}
            {data.memory.full
              ? ". Disk full. Free space before you steal, back up, or buy data."
              : ""}
          </p>
        ) : null}
      </main>
    </div>
  );
}

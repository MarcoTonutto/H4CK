import { useCallback, useEffect, useMemo, useState } from "react";
import type { GlobalNews23StatusResponse } from "@h4ck/shared";
import { fetchGlobalNews23 } from "../api/client";
import { LoadingBlock } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import {
  BANNER_ADS,
  BANNER_EVERY_N,
  POPUP_ADS,
  type FakeAd,
} from "./globalNews23Ads";
import styles from "./GlobalNews23.module.css";

interface Props {
  onClose: () => void;
}

function FakeBanner({ ad }: { ad: FakeAd }) {
  return (
    <aside className={styles.adBanner} aria-label={`Sponsored: ${ad.brand}`}>
      <p className={styles.adLabel}>Advertisement</p>
      <button
        type="button"
        className={styles.adBannerHit}
        onClick={(e) => e.preventDefault()}
        aria-label={`${ad.brand} — ${ad.cta} (fake ad)`}
      >
        <img src={ad.src} alt="" className={styles.adBannerImg} />
        <span className={styles.adBannerMeta}>
          <strong>{ad.brand}</strong>
          <span>{ad.tagline}</span>
          <span className={styles.adCta}>{ad.cta}</span>
        </span>
      </button>
    </aside>
  );
}

function FakePopupStack({
  open,
  ad,
  onClose,
}: {
  open: boolean;
  ad: FakeAd | null;
  onClose: () => void;
}) {
  if (!open || !ad) return null;

  return (
    <div className={styles.adPopupLayer} role="presentation">
      <div
        className={styles.adPopup}
        role="dialog"
        aria-modal="true"
        aria-label={`Sponsored popup: ${ad.brand}`}
      >
        <div className={styles.adPopupChrome}>
          <span className={styles.adPopupTitle}>
            ★ SPECIAL OFFER ★ — {ad.brand}
          </span>
          <button
            type="button"
            className={styles.adPopupClose}
            onClick={onClose}
            aria-label="Close advertisement"
          >
            ×
          </button>
        </div>
        <button
          type="button"
          className={styles.adPopupBody}
          onClick={(e) => e.preventDefault()}
          aria-label={`${ad.brand} — ${ad.cta} (fake ad)`}
        >
          <img src={ad.src} alt="" className={styles.adPopupImg} />
          <p className={styles.adPopupTag}>{ad.tagline}</p>
          <span className={styles.adPopupCta}>{ad.cta}</span>
        </button>
        <p className={styles.adPopupFine}>
          Not a real offer · cosmetic desk clutter · no tracking
        </p>
      </div>
    </div>
  );
}

function interleaveBanners<T extends { id: string }>(
  items: T[],
  banners: FakeAd[],
): Array<{ type: "item"; item: T } | { type: "ad"; ad: FakeAd }> {
  const out: Array<{ type: "item"; item: T } | { type: "ad"; ad: FakeAd }> = [];
  items.forEach((item, i) => {
    out.push({ type: "item", item });
    if ((i + 1) % BANNER_EVERY_N === 0) {
      const ad = banners[Math.floor(i / BANNER_EVERY_N) % banners.length];
      if (ad) out.push({ type: "ad", ad });
    }
  });
  return out;
}

export function GlobalNews23App({ onClose }: Props) {
  const [data, setData] = useState<GlobalNews23StatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"headlines" | "nations">("headlines");
  const [popupIndex, setPopupIndex] = useState(0);
  const [popupOpen, setPopupOpen] = useState(false);
  const [popupsDismissed, setPopupsDismissed] = useState(0);

  const reload = useCallback(async () => {
    const status = await fetchGlobalNews23();
    setData(status);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    reload()
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load desk");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  // Mid-2000s vibe: first popup after a short delay, then another after close.
  useEffect(() => {
    if (!data?.installed || POPUP_ADS.length === 0) return;
    if (popupsDismissed >= POPUP_ADS.length) return;
    if (popupOpen) return;

    const delay = popupsDismissed === 0 ? 1800 : 2200;
    const t = window.setTimeout(() => {
      setPopupIndex(popupsDismissed % POPUP_ADS.length);
      setPopupOpen(true);
    }, delay);
    return () => window.clearTimeout(t);
  }, [data?.installed, popupsDismissed, popupOpen]);

  const phase = resolveLoadPhase({
    loading,
    error,
    settled: data !== null,
    isEmpty: data !== null && data.headlines.length === 0 && data.installed,
  });

  const feedRows = useMemo(() => {
    if (!data?.installed) return [];
    return interleaveBanners(data.headlines.slice(0, 40), BANNER_ADS);
  }, [data]);

  const activePopup = POPUP_ADS[popupIndex] ?? null;
  const topBanner = BANNER_ADS[0];
  const nationsBanner = BANNER_ADS[1] ?? BANNER_ADS[0];

  const closePopup = () => {
    setPopupOpen(false);
    setPopupsDismissed((n) => n + 1);
  };

  return (
    <div
      className={styles.shell}
      data-app="globalnews23"
      role="dialog"
      aria-modal="true"
    >
      <header className={styles.masthead}>
        <button type="button" className={styles.back} onClick={onClose}>
          ← Home
        </button>
        <div className={styles.titleBlock}>
          <p className={styles.edition}>World desk · read-only</p>
          <h1 className={styles.brand}>GlobalNews23</h1>
        </div>
        <p className={styles.day}>{data?.gameDayUtc ?? "—"}</p>
      </header>

      <div className={styles.tabs} role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "headlines"}
          data-active={tab === "headlines" ? "true" : "false"}
          onClick={() => setTab("headlines")}
        >
          Headlines
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "nations"}
          data-active={tab === "nations" ? "true" : "false"}
          onClick={() => setTab("nations")}
        >
          Nations
        </button>
      </div>

      <main className={styles.main}>
        {phase === "loading" || phase === "idle" ? (
          <LoadingBlock label="Loading wire desk…" size={18} />
        ) : null}

        {error ? <p className={styles.error}>{error}</p> : null}

        {data && !data.installed ? (
          <p className={styles.note}>
            Install GlobalNews23 from the Store to open the geopolitics desk.
          </p>
        ) : null}

        {data?.installed && tab === "headlines" ? (
          <section className={styles.feed} aria-label="Headlines">
            {topBanner ? <FakeBanner ad={topBanner} /> : null}
            {feedRows.map((row, i) =>
              row.type === "ad" ? (
                <FakeBanner key={`ad-${row.ad.id}-${i}`} ad={row.ad} />
              ) : (
                <article
                  key={row.item.id}
                  className={styles.card}
                  data-kind={row.item.kind}
                >
                  <p className={styles.kind}>{row.item.kind}</p>
                  <h2>{row.item.title}</h2>
                  <p>{row.item.body}</p>
                </article>
              ),
            )}
            <p className={styles.note}>{data.note}</p>
          </section>
        ) : null}

        {data?.installed && tab === "nations" ? (
          <section className={styles.nations} aria-label="Nations">
            {nationsBanner ? <FakeBanner ad={nationsBanner} /> : null}
            {data.nations.map((n, i) => (
              <div key={n.id} className={styles.nationBlock}>
                <article className={styles.nation}>
                  <header>
                    <h2>{n.name}</h2>
                    <p>
                      {n.bloc} · {n.size} · hack {n.hackDifficulty}
                    </p>
                  </header>
                  <p className={styles.axes}>
                    {n.axes.economy} · {n.axes.power} · {n.axes.foreign}
                  </p>
                  <div className={styles.cols}>
                    <div>
                      <p className={styles.colTitle}>Top sectors</p>
                      <ol>
                        {n.topSectors.map((s) => (
                          <li key={s.sectorId}>
                            {s.name}{" "}
                            <span>{(s.affinity * 100).toFixed(0)}%</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                    <div>
                      <p className={styles.colTitle}>Friends</p>
                      <ul>
                        {n.friends.length === 0 ? (
                          <li className={styles.muted}>None listed</li>
                        ) : (
                          n.friends.map((f) => <li key={f.id}>{f.name}</li>)
                        )}
                      </ul>
                    </div>
                    <div>
                      <p className={styles.colTitle}>Rivals</p>
                      <ul>
                        {n.rivals.length === 0 ? (
                          <li className={styles.muted}>None listed</li>
                        ) : (
                          n.rivals.map((r) => <li key={r.id}>{r.name}</li>)
                        )}
                      </ul>
                    </div>
                  </div>
                </article>
                {(i + 1) % 4 === 0
                  ? (() => {
                      const mid = BANNER_ADS[(i + 2) % BANNER_ADS.length];
                      return mid ? <FakeBanner ad={mid} /> : null;
                    })()
                  : null}
              </div>
            ))}
            <p className={styles.note}>{data.note}</p>
          </section>
        ) : null}
      </main>

      <FakePopupStack open={popupOpen} ad={activePopup} onClose={closePopup} />
    </div>
  );
}

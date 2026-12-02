import { useCallback, useEffect, useState } from "react";
import type { GlobalNews23StatusResponse } from "@h4ck/shared";
import { fetchGlobalNews23 } from "../api/client";
import { LoadingBlock } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./GlobalNews23.module.css";

interface Props {
  onClose: () => void;
}

export function GlobalNews23App({ onClose }: Props) {
  const [data, setData] = useState<GlobalNews23StatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"headlines" | "nations">("headlines");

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

  const phase = resolveLoadPhase({
    loading,
    error,
    settled: data !== null,
    isEmpty: data !== null && data.headlines.length === 0 && data.installed,
  });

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
            {data.headlines.slice(0, 40).map((h) => (
              <article key={h.id} className={styles.card} data-kind={h.kind}>
                <p className={styles.kind}>{h.kind}</p>
                <h2>{h.title}</h2>
                <p>{h.body}</p>
              </article>
            ))}
            <p className={styles.note}>{data.note}</p>
          </section>
        ) : null}

        {data?.installed && tab === "nations" ? (
          <section className={styles.nations} aria-label="Nations">
            {data.nations.map((n) => (
              <article key={n.id} className={styles.nation}>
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
            ))}
            <p className={styles.note}>{data.note}</p>
          </section>
        ) : null}
      </main>
    </div>
  );
}

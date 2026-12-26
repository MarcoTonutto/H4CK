import { useCallback, useEffect, useState } from "react";
import type { AntivirusStatusResponse } from "@h4ck/shared";
import {
  fetchAntivirus,
  removeAntivirusInfection,
  startAntivirusScan,
} from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./Antivirus.module.css";

interface Props {
  onClose: () => void;
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function formatDuration(ms: number): string {
  const hours = Math.max(0, Math.round(ms / 3_600_000));
  if (hours >= 48) return `${Math.round(hours / 24)} days`;
  if (hours >= 24) return "1 day";
  return `${hours} hours`;
}

export function AntivirusApp({ onClose }: Props) {
  const [data, setData] = useState<AntivirusStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    setData(await fetchAntivirus());
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        await reload();
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Could not load Antivirus",
        );
      } finally {
        setLoading(false);
      }
    })();
  }, [reload]);

  const phase = resolveLoadPhase({
    loading,
    error,
    settled: Boolean(data),
    isEmpty: false,
  });

  async function run(action: () => Promise<AntivirusStatusResponse>) {
    setBusy(true);
    setError(null);
    try {
      setData(await action());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.shell} data-app="antivirus">
      <header className={styles.header}>
        <button type="button" className={styles.back} onClick={onClose}>
          Home
        </button>
        <div className={styles.titleBlock}>
          <p className={styles.kicker}>System scanner</p>
          <h1 className={styles.title}>Antivirus</h1>
        </div>
        <span className={styles.wallet}>
          {data ? formatMoney(data.money) : ""}
        </span>
      </header>
      <div className={styles.body}>
        {phase === "loading" ? (
          <LoadingBlock label="Loading Antivirus..." />
        ) : null}
        {error ? (
          <div className={styles.error} role="alert">
            {error}
          </div>
        ) : null}
        {data && !data.installed ? (
          <p className={styles.meta}>Buy Antivirus from Store.</p>
        ) : null}
        {data?.installed ? (
          <>
            <section className={styles.panel}>
              <h2>Scan</h2>
              <p className={styles.meta}>
                A scan costs half of the cheapest ServerHub upgrade you
                can buy now
                {data.cheapestUpgrade != null
                  ? ` (${formatMoney(data.cheapestUpgrade)})`
                  : ""}
                . Base time is 24 hours, plus 12 hours for each virus found.
              </p>
              <p className={styles.meta}>
                Scan price now:{" "}
                {data.scanCostNow == null
                  ? "unavailable"
                  : formatMoney(data.scanCostNow)}
              </p>
              <p className={styles.meta}>
                Removing one virus costs the same as a scan:{" "}
                {data.removeCostNow == null
                  ? "unavailable"
                  : formatMoney(data.removeCostNow)}
              </p>
              {data.scan?.status === "running" ? (
                <>
                  <p>
                    Scan running until{" "}
                    {new Date(data.scan.endsAt).toLocaleString("en-GB")}
                  </p>
                  <div
                    className={styles.scanMeter}
                    role="progressbar"
                    aria-label="Scan in progress"
                  />
                </>
              ) : (
                <button
                  type="button"
                  className={styles.btn}
                  disabled={busy || data.scanCostNow == null}
                  onClick={() => void run(() => startAntivirusScan())}
                >
                  <BusyLabel busy={busy} idle="Start scan" pending="Starting..." />
                </button>
              )}
            </section>
            <section className={styles.panel}>
              <h2>Findings</h2>
              {data.findings == null ? (
                <p className={styles.meta}>Finish a scan to see viruses.</p>
              ) : (
                <>
                  {data.scan?.status === "running" ? (
                    <p className={styles.meta}>
                      These results stay until the new scan finishes.
                    </p>
                  ) : null}
                  {data.findings.length === 0 ? (
                    <p className={styles.meta}>No virus found.</p>
                  ) : (
                    data.findings.map((f) => (
                      <article key={f.infectionId} className={styles.item}>
                        <strong>{f.name}</strong>
                        <p className={styles.meta}>
                          From {f.creatorNick}. Active for{" "}
                          {formatDuration(f.activeForMs)}.
                        </p>
                        <button
                          type="button"
                          className={styles.btn}
                          disabled={
                            busy ||
                            data.scan?.status === "running" ||
                            data.removeCostNow == null
                          }
                          onClick={() =>
                            void run(() =>
                              removeAntivirusInfection(f.infectionId),
                            )
                          }
                        >
                          {data.removeCostNow == null
                            ? "Remove unavailable"
                            : `Remove for ${formatMoney(data.removeCostNow)}`}
                        </button>
                      </article>
                    ))
                  )}
                </>
              )}
            </section>
          </>
        ) : null}
      </div>
    </div>
  );
}

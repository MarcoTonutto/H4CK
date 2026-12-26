import { useCallback, useEffect, useState } from "react";
import type {
  DeadDropDonutStatusResponse,
  DeadDropDonutUpgradeId,
} from "@h4ck/shared";
import {
  buyDeadDropDonutUpgrade,
  fetchDeadDropDonut,
} from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./DeadDropDonut.module.css";

interface Props {
  onClose: () => void;
}

type TabId = "status" | "programs" | "notice";

const MODULE_CODES: Record<DeadDropDonutUpgradeId, string> = {
  quiet_keys: "TUN-01",
  bot_blanket: "TUN-02",
  quick_cool: "TUN-03",
  soft_restart: "TUN-04",
};

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function formatKeep(factor: number): string {
  const kept = Math.round(factor * 100);
  return `${kept}% kept`;
}

function effectLabel(id: DeadDropDonutUpgradeId, factor: number): string {
  if (id === "quick_cool") {
    const days = (7 * factor).toFixed(1);
    return `${days} day cool-down`;
  }
  if (id === "soft_restart") {
    const pct = Math.round(50 * factor);
    return `${pct}% after raid`;
  }
  const cut = Math.round((1 - factor) * 100);
  return cut === 0 ? "No cut yet" : `${cut}% quieter fails`;
}

function TunnelMark() {
  return (
    <svg
      className={styles.mark}
      viewBox="0 0 48 48"
      width="44"
      height="44"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="24" cy="24" r="20" fill="#122033" stroke="#3ee0c2" strokeWidth="2" />
      <circle cx="24" cy="24" r="9" fill="#071018" stroke="#f0a36a" strokeWidth="2" />
      <path
        d="M8 24h8M32 24h8"
        stroke="#3ee0c2"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function TunnelViz({ live }: { live: boolean }) {
  return (
    <div
      className={styles.tunnel}
      data-live={live ? "true" : "false"}
      aria-hidden="true"
    >
      <div className={styles.tunnelGlow} />
      <div className={styles.tunnelPipe}>
        <span className={styles.packet} />
        <span className={styles.packet} />
        <span className={styles.packet} />
        <span className={styles.packet} />
        <span className={styles.packet} />
      </div>
      <div className={styles.tunnelLock}>
        <span className={styles.lockShackle} />
        <span className={styles.lockBody} />
      </div>
    </div>
  );
}

export function DeadDropDonutApp({ onClose }: Props) {
  const [data, setData] = useState<DeadDropDonutStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>("programs");

  const reload = useCallback(async () => {
    const status = await fetchDeadDropDonut();
    setData(status);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    reload()
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load Dead Drop Donut",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  async function onBuy(upgradeId: DeadDropDonutUpgradeId) {
    setBusy(upgradeId);
    setError(null);
    try {
      const next = await buyDeadDropDonutUpgrade(upgradeId);
      setData(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Purchase failed");
    } finally {
      setBusy(null);
    }
  }

  const phase = resolveLoadPhase({
    loading,
    error,
    settled: data != null,
    isEmpty: false,
  });
  const trackingPct = Math.round((data?.tracking ?? 0) * 100);
  const tunnelLive = Boolean(data?.installed);

  return (
    <section
      className={styles.shell}
      data-app="deaddropdonut"
      aria-label="Dead Drop Donut"
    >
      <header className={styles.header}>
        <button type="button" className={styles.home} onClick={onClose}>
          Home
        </button>
        <TunnelMark />
        <div className={styles.brandBlock}>
          <h1 className={styles.brand}>Dead Drop Donut</h1>
          <p className={styles.tagline}>Cover tunnel for quieter exits</p>
        </div>
        <span className={styles.livePill} data-live={tunnelLive ? "true" : "false"}>
          {tunnelLive ? "Tunnel on" : "Tunnel idle"}
        </span>
      </header>

      <div className={styles.tunnelBar}>
        <TunnelViz live={tunnelLive} />
        <p className={styles.tunnelCaption}>
          {tunnelLive
            ? "Encrypted cover is wrapping your exits."
            : "Install from Store to bring the cover tunnel online."}
        </p>
      </div>

      <nav className={styles.tabs} aria-label="Dead Drop Donut sections">
        <button
          type="button"
          className={styles.tab}
          data-active={tab === "status"}
          aria-current={tab === "status" ? "page" : undefined}
          onClick={() => setTab("status")}
        >
          Status
        </button>
        <button
          type="button"
          className={styles.tab}
          data-active={tab === "programs"}
          aria-current={tab === "programs" ? "page" : undefined}
          onClick={() => setTab("programs")}
        >
          Cover
        </button>
        <button
          type="button"
          className={styles.tab}
          data-active={tab === "notice"}
          aria-current={tab === "notice" ? "page" : undefined}
          onClick={() => setTab("notice")}
        >
          Notes
        </button>
      </nav>

      <div className={styles.main}>
        {phase === "loading" ? (
          <LoadingBlock label="Opening tunnel…" />
        ) : null}
        {error ? (
          <div className={styles.errorBox} role="alert">
            {error}
          </div>
        ) : null}

        {data ? (
          <>
            {tab === "status" ? (
              <div className={styles.panel}>
                <div className={styles.panelTitle}>Current cover</div>
                <div className={styles.panelBody}>
                  <dl className={styles.stats}>
                    <div>
                      <dt>Interception</dt>
                      <dd>
                        <strong>{trackingPct}%</strong>
                        <div
                          className={styles.meterOuter}
                          role="progressbar"
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={trackingPct}
                          aria-label="Interception"
                        >
                          <div
                            className={styles.meterInner}
                            style={{ width: `${trackingPct}%` }}
                          />
                        </div>
                      </dd>
                    </div>
                    <div>
                      <dt>Wallet</dt>
                      <dd>{formatMoney(data.money)} money</dd>
                    </div>
                    <div>
                      <dt>App installed</dt>
                      <dd>{data.installed ? "Yes" : "No"}</dd>
                    </div>
                    <div>
                      <dt>Tunnel</dt>
                      <dd>
                        {data.installed
                          ? "Cover route active"
                          : "Waiting for install"}
                      </dd>
                    </div>
                  </dl>
                  {!data.installed ? (
                    <div className={styles.noteBox}>
                      Install Dead Drop Donut from Store to buy upgrades. Owned
                      levels still apply.
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            {tab === "programs" ? (
              <>
                <div className={styles.noteBox}>{data.permanenceNote}</div>
                {!data.installed ? (
                  <div className={styles.errorBox}>
                    Install Dead Drop Donut from Store to buy upgrades. Owned
                    levels still apply.
                  </div>
                ) : null}
                <p className={styles.moneyLine}>
                  Available funds: <b>{formatMoney(data.money)}</b> money
                  {" · "}
                  Interception now: <b>{trackingPct}%</b>
                </p>

                {data.upgrades.map((up) => (
                  <div key={up.id} className={styles.panel}>
                    <div className={styles.panelTitle}>
                      {MODULE_CODES[up.id]} · {up.name}
                    </div>
                    <div className={styles.panelBody}>
                      <p className={styles.blurb}>{up.blurb}</p>
                      <dl className={styles.stats}>
                        <div>
                          <dt>Current level</dt>
                          <dd>
                            {up.level} / {up.maxLevel}
                          </dd>
                        </div>
                        <div>
                          <dt>Effect now</dt>
                          <dd>
                            {effectLabel(up.id, up.keepFactor)} (
                            {formatKeep(up.keepFactor)})
                          </dd>
                        </div>
                        <div>
                          <dt>Effect next</dt>
                          <dd>
                            {up.nextKeepFactor == null
                              ? "Maximum level reached"
                              : `${effectLabel(up.id, up.nextKeepFactor)} (${formatKeep(up.nextKeepFactor)})`}
                          </dd>
                        </div>
                        <div>
                          <dt>Next price</dt>
                          <dd>
                            {up.nextCost == null
                              ? "None"
                              : `${formatMoney(up.nextCost)} money`}
                          </dd>
                        </div>
                      </dl>
                      {up.canUpgrade && up.nextCost != null ? (
                        <div className={styles.formActions}>
                          <button
                            type="button"
                            className={styles.buyButton}
                            disabled={
                              !data.installed ||
                              busy != null ||
                              data.money < up.nextCost
                            }
                            onClick={() => void onBuy(up.id)}
                          >
                            <BusyLabel
                              busy={busy === up.id}
                              idle={`Buy level ${up.level + 1} (${formatMoney(up.nextCost)})`}
                              pending="Routing…"
                            />
                          </button>
                        </div>
                      ) : (
                        <p className={styles.maxedLine}>
                          Maximum level reached for this cover.
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </>
            ) : null}

            {tab === "notice" ? (
              <div className={styles.panel}>
                <div className={styles.panelTitle}>How the cover works</div>
                <div className={styles.panelBody}>
                  <div className={styles.noteBox}>{data.permanenceNote}</div>
                  <ol className={styles.noticeList}>
                    <li>
                      Log Wipe reduces Interception gain when your own hacks
                      fail.
                    </li>
                    <li>
                      Zombie Proxies reduces Interception gain when your
                      DataCrawlers fail.
                    </li>
                    <li>
                      Lay Low shortens the Interception cool-down window.
                    </li>
                    <li>
                      Burner Identity lowers Interception after a police raid.
                    </li>
                    <li>
                      Each program has five levels. Every level keeps ten
                      percent less of the base effect (level five keeps fifty
                      percent).
                    </li>
                  </ol>
                </div>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </section>
  );
}

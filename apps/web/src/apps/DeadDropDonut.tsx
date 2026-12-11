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

const FORM_CODES: Record<DeadDropDonutUpgradeId, string> = {
  quiet_keys: "ISO-DDD-01",
  bot_blanket: "ISO-DDD-02",
  quick_cool: "ISO-DDD-03",
  soft_restart: "ISO-DDD-04",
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

function PoliceCrest() {
  return (
    <svg
      className={styles.crest}
      viewBox="0 0 64 72"
      width="56"
      height="64"
      aria-hidden="true"
      focusable="false"
    >
      <polygon
        points="32,2 58,14 58,40 32,70 6,40 6,14"
        fill="#c9d3de"
        stroke="#1a2a44"
        strokeWidth="2"
      />
      <polygon
        points="32,8 52,17 52,38 32,62 12,38 12,17"
        fill="#243a5e"
        stroke="#0d1a2e"
        strokeWidth="1"
      />
      <circle cx="32" cy="30" r="11" fill="#e8eef4" stroke="#0d1a2e" />
      <text
        x="32"
        y="34"
        textAnchor="middle"
        fontFamily="Times New Roman, Times, serif"
        fontSize="11"
        fontWeight="700"
        fill="#1a2a44"
      >
        ISO
      </text>
      <rect x="18" y="44" width="28" height="8" fill="#8fa0b5" stroke="#0d1a2e" />
      <text
        x="32"
        y="50.5"
        textAnchor="middle"
        fontFamily="Verdana, Tahoma, sans-serif"
        fontSize="5"
        fill="#0d1a2e"
      >
        MPS
      </text>
    </svg>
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
  const visitorCount =
    1_284_392 +
    (data ? Math.floor(data.money % 997) + data.upgrades.reduce((s, u) => s + u.level, 0) * 17 : 0);

  return (
    <section className={styles.shell} aria-label="Dead Drop Donut">
      <div className={styles.topStrip}>
        <button type="button" className={styles.exitLink} onClick={onClose}>
          &lt;&lt; Exit portal
        </button>
        <span className={styles.topStripRight}>
          Document set: DDD / PUBLIC / EN
        </span>
      </div>

      <header className={styles.masthead}>
        <PoliceCrest />
        <div className={styles.mastheadText}>
          <p className={styles.ministry}>
            Ministry of Public Safety
          </p>
          <h1 className={styles.office}>
            Interception Services Office
          </h1>
          <p className={styles.portalName}>
            Dead Drop Donut - Mitigation Enrollment Portal
          </p>
        </div>
      </header>

      <nav className={styles.tabs} aria-label="Portal sections">
        <button
          type="button"
          className={styles.tab}
          data-active={tab === "status"}
          aria-current={tab === "status" ? "page" : undefined}
          onClick={() => setTab("status")}
        >
          1. Status
        </button>
        <button
          type="button"
          className={styles.tab}
          data-active={tab === "programs"}
          aria-current={tab === "programs" ? "page" : undefined}
          onClick={() => setTab("programs")}
        >
          2. Programs
        </button>
        <button
          type="button"
          className={styles.tab}
          data-active={tab === "notice"}
          aria-current={tab === "notice" ? "page" : undefined}
          onClick={() => setTab("notice")}
        >
          3. Notice
        </button>
      </nav>

      <div className={styles.main}>
        {phase === "loading" ? (
          <LoadingBlock label="Loading registry…" />
        ) : null}
        {error ? (
          <div className={styles.errorBox} role="alert">
            <strong>System message:</strong> {error}
          </div>
        ) : null}

        {data ? (
          <>
            {tab === "status" ? (
              <div className={styles.panel}>
                <div className={styles.panelTitle}>
                  Section A - Current Interception Record
                </div>
                <div className={styles.panelBody}>
                  <table className={styles.table}>
                    <tbody>
                      <tr className={styles.rowAlt}>
                        <th scope="row">Interception level</th>
                        <td>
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
                        </td>
                      </tr>
                      <tr>
                        <th scope="row">Wallet balance</th>
                        <td>{formatMoney(data.money)} money</td>
                      </tr>
                      <tr className={styles.rowAlt}>
                        <th scope="row">App installed</th>
                        <td>{data.installed ? "Yes" : "No"}</td>
                      </tr>
                      <tr>
                        <th scope="row">Enrollment office</th>
                        <td>Interception Services Office / DDD desk</td>
                      </tr>
                    </tbody>
                  </table>
                  {!data.installed ? (
                    <div className={styles.yellowBox}>
                      <strong>Attention:</strong> Install Dead Drop Donut from
                      Store to buy upgrades. Owned levels still apply.
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            {tab === "programs" ? (
              <>
                <div className={styles.yellowBox}>
                  <strong>Official notice:</strong> {data.permanenceNote}
                </div>
                {!data.installed ? (
                  <div className={styles.errorBox}>
                    <strong>Enrollment blocked:</strong> Install Dead Drop Donut
                    from Store to buy upgrades. Owned levels still apply.
                  </div>
                ) : null}
                <p className={styles.moneyLine}>
                  Available funds: <b>{formatMoney(data.money)}</b> money &nbsp;|&nbsp;
                  Interception now: <b>{trackingPct}%</b>
                </p>

                {data.upgrades.map((up, index) => (
                  <div key={up.id} className={styles.panel}>
                    <div className={styles.panelTitle}>
                      Form {FORM_CODES[up.id]} - {up.name} (item{" "}
                      {index + 1} of {data.upgrades.length})
                    </div>
                    <div className={styles.panelBody}>
                      <p className={styles.blurb}>{up.blurb}</p>
                      <table className={styles.table}>
                        <thead>
                          <tr>
                            <th scope="col">Field</th>
                            <th scope="col">Value</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr className={styles.rowAlt}>
                            <th scope="row">Current level</th>
                            <td>
                              {up.level} / {up.maxLevel}
                            </td>
                          </tr>
                          <tr>
                            <th scope="row">Effect now</th>
                            <td>
                              {effectLabel(up.id, up.keepFactor)} (
                              {formatKeep(up.keepFactor)})
                            </td>
                          </tr>
                          <tr className={styles.rowAlt}>
                            <th scope="row">Effect next</th>
                            <td>
                              {up.nextKeepFactor == null
                                ? "Maximum level reached"
                                : `${effectLabel(up.id, up.nextKeepFactor)} (${formatKeep(up.nextKeepFactor)})`}
                            </td>
                          </tr>
                          <tr>
                            <th scope="row">Next fee</th>
                            <td>
                              {up.nextCost == null
                                ? "N/A"
                                : `${formatMoney(up.nextCost)} money`}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                      {up.canUpgrade && up.nextCost != null ? (
                        <div className={styles.formActions}>
                          <button
                            type="button"
                            className={styles.formButton}
                            disabled={
                              !data.installed ||
                              busy != null ||
                              data.money < up.nextCost
                            }
                            onClick={() => void onBuy(up.id)}
                          >
                            <BusyLabel
                              busy={busy === up.id}
                              idle={`Submit level ${up.level + 1} (${formatMoney(up.nextCost)})`}
                              pending="Processing…"
                            />
                          </button>
                          <span className={styles.formHint}>
                            Press once. Duplicate charges are rejected.
                          </span>
                        </div>
                      ) : (
                        <p className={styles.maxedLine}>
                          Status: maximum level recorded for this program.
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </>
            ) : null}

            {tab === "notice" ? (
              <div className={styles.panel}>
                <div className={styles.panelTitle}>
                  Section C - Standing Orders
                </div>
                <div className={styles.panelBody}>
                  <div className={styles.yellowBox}>
                    <strong>Retention rule:</strong> {data.permanenceNote}
                  </div>
                  <ol className={styles.noticeList}>
                    <li>
                      Log Wipe reduces Interception gain when your own hacks
                      fail.
                    </li>
                    <li>
                      Zombie Proxies reduces Interception gain when your AI
                      Agents fail.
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
                  <p className={styles.noticeMeta}>
                    Published by Interception Services Office. Reference portal
                    Dead Drop Donut. Language: English only.
                  </p>
                </div>
              </div>
            ) : null}
          </>
        ) : null}
      </div>

      <footer className={styles.footer}>
        <p>
          Unauthorized access is prohibited. This portal is provided for
          enrolled operators of the Ministry of Public Safety, Interception
          Services Office. Content may be archived without notice.
        </p>
        <p className={styles.visitor}>
          Visitors since 01 Jan 2003:{" "}
          <b>{formatMoney(visitorCount)}</b>
          {" "}&nbsp;|&nbsp; Last revised: 11 Dec 2006 &nbsp;|&nbsp; Best viewed
          800x600
        </p>
      </footer>
    </section>
  );
}

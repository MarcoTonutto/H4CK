import { useCallback, useEffect, useState } from "react";
import {
  missionTargetHackType,
  missionsHackTypeLabel,
  type HackType,
  missionsPackLabel,
  type MissionBonusView,
  type MissionKind,
  type MissionView,
  type MissionsStatusResponse,
  type MissionTargetRef,
  isFakeNewserHackType,
  missionsTradeApp,
  missionsTradeLabel,
  missionsTradeMinQty,
  type MissionTradeApp,
} from "@h4ck/shared";
import { fetchMissions } from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./Missions.module.css";

interface Props {
  onClose: () => void;
  onOpenH4ck?: (target: {
    targetKind: MissionTargetRef["kind"];
    targetId: string;
    targetLabel: string;
    hackType?: HackType;
  }) => void;
  onOpenTradeApp?: (app: MissionTradeApp) => void;
}

const PAGE_KEY = "h4ck.missions.page";

const PAGES: { kind: MissionKind; label: string; renewal: string }[] = [
  {
    kind: "daily",
    label: "Daily",
    renewal: "New jobs arrive every day at midnight UTC.",
  },
  {
    kind: "weekly",
    label: "Weekly",
    renewal: "New jobs arrive every Monday at midnight UTC.",
  },
];

/** Opening a job leaves Missions, so the chosen page is kept for the return. */
function readPage(): MissionKind {
  try {
    return sessionStorage.getItem(PAGE_KEY) === "weekly" ? "weekly" : "daily";
  } catch {
    return "daily";
  }
}

function savePage(page: MissionKind): void {
  try {
    sessionStorage.setItem(PAGE_KEY, page);
  } catch {
    /* Storage may be unavailable. */
  }
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function BonusPanel({ bonus }: { bonus: MissionBonusView }) {
  const pack = missionsPackLabel(bonus.pack);
  return (
    <section
      className={`${styles.bonus} ${bonus.granted ? styles.bonusDone : ""}`}
      aria-label="Bonus"
    >
      <div className={styles.cardHead}>
        <h2>{bonus.granted ? `${pack} received` : `Bonus: ${pack}`}</h2>
        <span className={styles.badge}>
          {bonus.completed} of {bonus.required} done
        </span>
      </div>
      <div className={styles.meter} aria-hidden="true">
        {Array.from({ length: bonus.required }, (_, i) => (
          <span
            key={i}
            className={i < bonus.completed ? styles.meterOn : undefined}
          />
        ))}
      </div>
      <p className={styles.brief}>
        {bonus.granted
          ? `All jobs finished. Your ${bonus.cards} cards are in BigBlackMarket.`
          : `Finish all ${bonus.required} jobs to get ${bonus.cards} cards.`}
      </p>
    </section>
  );
}

function MissionCard({
  mission,
  onOpenH4ck,
  onOpenTradeApp,
}: {
  mission: MissionView;
  onOpenH4ck?: Props["onOpenH4ck"];
  onOpenTradeApp?: Props["onOpenTradeApp"];
}) {
  const done = mission.status === "completed";
  return (
    <article className={`${styles.card} ${done ? styles.cardDone : ""}`}>
      <header className={styles.cardHead}>
        <h2>{mission.title}</h2>
        <span className={styles.badge}>{done ? "Done" : "Open"}</span>
      </header>
      {mission.brief && !(done && mission.steps.length > 0) ? (
        <p className={styles.brief}>{mission.brief}</p>
      ) : null}
      {mission.targets.length > 0 ? (
        <ul className={styles.list}>
          {mission.targets.map((target) => (
            <li key={`${target.kind}:${target.id}`}>
              <span>
                {target.done ? "Done: " : ""}
                {`${missionsHackTypeLabel(missionTargetHackType(target))}: `}
                {target.label}
              </span>
              {!target.done && onOpenH4ck ? (
                <button
                  type="button"
                  className={styles.linkBtn}
                  onClick={() =>
                    onOpenH4ck({
                      targetKind: target.kind,
                      targetId: target.id,
                      targetLabel: target.label,
                      hackType: missionTargetHackType(target),
                    })
                  }
                >
                  {isFakeNewserHackType(missionTargetHackType(target))
                    ? "Open FakeNewser"
                    : "Open H4CK"}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {mission.steps.length > 0 ? (
        <ul className={styles.list}>
          {mission.steps.map((step, idx) => {
            const app = missionsTradeApp(step.kind);
            return (
              <li key={`${step.kind}-${idx}`}>
                <span>
                  {step.done ? "Done: " : ""}
                  {missionsTradeLabel(
                    step.kind,
                    step.qty ?? missionsTradeMinQty(step.kind),
                  )}
                </span>
                {!step.done && onOpenTradeApp ? (
                  <button
                    type="button"
                    className={styles.linkBtn}
                    onClick={() => onOpenTradeApp(app)}
                  >
                    {app === "mail" ? "Open Mail" : "Open BigBlackMarket"}
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      <p className={styles.reward}>
        Reward:{" "}
        {mission.rewardMoney > 0
          ? `${formatMoney(mission.rewardMoney)} money`
          : "No reward listed"}
      </p>
    </article>
  );
}

export function MissionsApp({ onClose, onOpenH4ck, onOpenTradeApp }: Props) {
  const [status, setStatus] = useState<MissionsStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState<MissionKind>(readPage);

  const choosePage = (next: MissionKind) => {
    setPage(next);
    savePage(next);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await fetchMissions();
      setStatus(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Missions");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const phase = resolveLoadPhase({
    loading,
    error,
    settled: status != null || Boolean(error),
    isEmpty: false,
  });

  const missions =
    (page === "daily" ? status?.dailyMissions : status?.weeklyMissions) ?? [];
  const bonus = page === "daily" ? status?.dailyBonus : status?.weeklyBonus;

  return (
    <div
      className={styles.shell}
      data-app="missions"
      role="dialog"
      aria-modal="true"
    >
      <header className={styles.header}>
        <button type="button" className={styles.back} onClick={onClose}>
          Home
        </button>
        <div>
          <h1 className={styles.brand}>Missions</h1>
          <p className={styles.sub}>Daily and weekly jobs</p>
        </div>
        <button
          type="button"
          className={styles.refresh}
          onClick={() => void load()}
          disabled={loading}
        >
          <BusyLabel busy={loading} idle="Refresh" pending="Loading" />
        </button>
      </header>
      {status?.unlocked ? (
        <div className={styles.tabs} role="tablist" aria-label="Missions pages">
          {PAGES.map(({ kind, label }) => {
            const bonus =
              kind === "daily" ? status.dailyBonus : status.weeklyBonus;
            return (
              <button
                key={kind}
                type="button"
                role="tab"
                id={`missions-tab-${kind}`}
                aria-selected={page === kind}
                aria-controls="missions-page"
                className={`${styles.tab} ${page === kind ? styles.tabActive : ""}`}
                onClick={() => choosePage(kind)}
              >
                {label}
                {bonus ? (
                  <span className={styles.tabCount}>
                    {bonus.completed}/{bonus.required}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
      <div className={styles.main}>
        {phase === "loading" ? <LoadingBlock label="Loading missions" /> : null}
        {error ? <p className={styles.error}>{error}</p> : null}
        {status && !status.unlocked ? (
          <p className={styles.empty}>
            Gambero opens Missions when the tutorial is done.
          </p>
        ) : null}
        {status?.unlocked ? (
          <div
            id="missions-page"
            role="tabpanel"
            aria-labelledby={`missions-tab-${page}`}
            className={styles.page}
          >
            {bonus ? <BonusPanel bonus={bonus} /> : null}
            {missions.length === 0 ? (
              <p className={styles.empty}>No {page} missions right now.</p>
            ) : (
              missions.map((mission) => (
                <MissionCard
                  key={mission.id}
                  mission={mission}
                  onOpenH4ck={onOpenH4ck}
                  onOpenTradeApp={onOpenTradeApp}
                />
              ))
            )}
            <p className={styles.renewal}>
              {PAGES.find((p) => p.kind === page)?.renewal}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

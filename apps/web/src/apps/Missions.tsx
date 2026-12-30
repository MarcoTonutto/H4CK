import { useCallback, useEffect, useState } from "react";
import {
  missionTargetHackType,
  missionsHackTypeLabel,
  type HackType,
  type MissionView,
  type MissionsStatusResponse,
  type MissionTargetRef,
  isFakeNewserHackType,
  isMissionTradeKind,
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

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function rewardLine(mission: MissionView): string {
  const parts: string[] = [];
  if (mission.rewardMoney > 0) {
    parts.push(`${formatMoney(mission.rewardMoney)} money`);
  }
  if (mission.rewardPack === "standard") parts.push("Standard pack");
  if (mission.rewardPack === "premium") parts.push("Premium pack");
  if (mission.rewardDataQty) {
    parts.push(`${mission.rewardDataQty} data`);
  }
  return parts.join(" · ") || "No reward listed";
}

function MissionCard({
  mission,
  empty,
  onOpenH4ck,
  onOpenTradeApp,
}: {
  mission: MissionView | null;
  empty: string;
  onOpenH4ck?: Props["onOpenH4ck"];
  onOpenTradeApp?: Props["onOpenTradeApp"];
}) {
  if (!mission) {
    return <p className={styles.empty}>{empty}</p>;
  }
  return (
    <article className={styles.card}>
      <header className={styles.cardHead}>
        <h2>{mission.title}</h2>
        <span className={styles.badge}>
          {mission.status === "completed" ? "Done" : "Open"}
        </span>
      </header>
      <p className={styles.brief}>{mission.brief}</p>
      {mission.targets.length > 0 ? (
        <ul className={styles.list}>
          {mission.targets.map((target) => (
            <li key={`${target.kind}:${target.id}`}>
              <span>
                {target.done
                  ? "Done: "
                  : `${missionsHackTypeLabel(missionTargetHackType(target))}: `}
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
            if (isMissionTradeKind(step.kind)) {
              const app = missionsTradeApp(step.kind);
              return (
                <li key={`${step.kind}-${idx}`} className={styles.trade}>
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
            }
            return (
              <li key={`${step.kind}-${idx}`}>
                {step.done ? "Done: " : "Next: "}
                {step.kind === "write" && `Write to ${step.playerLabel}`}
                {step.kind === "write_two" &&
                  `Write to ${step.playerLabel} and ${step.playerLabelB}`}
                {step.kind === "friend" && `Add ${step.playerLabel} as a friend`}
                {step.kind === "steal" && `Steal data from ${step.playerLabel}`}
                {step.kind === "apologize" &&
                  `Write to ${step.playerLabel} and apologize`}
              </li>
            );
          })}
        </ul>
      ) : null}
      <p className={styles.reward}>Reward: {rewardLine(mission)}</p>
    </article>
  );
}

export function MissionsApp({ onClose, onOpenH4ck, onOpenTradeApp }: Props) {
  const [status, setStatus] = useState<MissionsStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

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

  return (
    <div className={styles.shell} data-app="missions" role="dialog" aria-modal="true">
      <header className={styles.header}>
        <button type="button" className={styles.back} onClick={onClose}>
          Home
        </button>
        <div>
          <h1 className={styles.brand}>Missions</h1>
          <p className={styles.sub}>Daily, weekly, and secret jobs</p>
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
      <div className={styles.main}>
        {phase === "loading" ? <LoadingBlock label="Loading missions" /> : null}
        {error ? <p className={styles.error}>{error}</p> : null}
        {status && !status.unlocked ? (
          <p className={styles.empty}>
            Gambero opens Missions when the tutorial is done.
          </p>
        ) : null}
        {status?.unlocked ? (
          <>
            <MissionCard
              mission={status.daily}
              empty="No daily mission right now."
              onOpenH4ck={onOpenH4ck}
              onOpenTradeApp={onOpenTradeApp}
            />
            <MissionCard
              mission={status.weekly}
              empty="No weekly mission right now."
              onOpenH4ck={onOpenH4ck}
            />
            <MissionCard
              mission={status.secret}
              empty={
                status.nextSecretOn
                  ? `No secret mission yet. One may appear around ${status.nextSecretOn}.`
                  : "No secret mission right now."
              }
              onOpenH4ck={onOpenH4ck}
            />
          </>
        ) : null}
      </div>
    </div>
  );
}

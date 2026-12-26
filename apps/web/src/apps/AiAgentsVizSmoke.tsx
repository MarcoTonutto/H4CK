import { useEffect, useMemo, useState } from "react";
import type {
  AiAgentHistoryEntry,
  AiAgentView,
  HackJobView,
} from "@h4ck/shared";
import {
  ActiveAgentStatus,
  AgentHistory,
  AgentWorkingLane,
} from "./AiAgents";
import styles from "./AiAgents.module.css";

type Outcome = {
  id: number;
  at: string;
  agent: number;
  kind: "STEAL" | "SCAM";
  target: string;
  ok: boolean;
};

const TARGETS = [
  "GymMemberDesk_NPC",
  "CafeWiFi_NPC",
  "CornerShop_POS",
  "ParkingMeter_NPC",
  "NightClinic_NPC",
  "CityHallDesk",
];

function job(
  hackType: HackJobView["hackType"],
  label: string,
  chance: number,
  endsInMs: number,
): HackJobView {
  const now = Date.now();
  return {
    id: `smoke-job-${hackType}-${label}`,
    hackType,
    targetKind: "npc",
    targetId: `smoke-${label}`,
    targetLabel: label,
    status: "running",
    startedAt: new Date(now - 60_000).toISOString(),
    endsAt: new Date(now + endsInMs).toISOString(),
    completedAt: null,
    successChance: chance,
    result: null,
    missionId: null,
    agentId: "smoke",
    heatScale: 1,
  };
}

function sampleHistory(slot: number): AiAgentHistoryEntry[] {
  const now = Date.now();
  if (slot !== 1) return [];
  return [
    {
      id: "hist-fail-1",
      action: "scam",
      targetLabel: "CafeWiFi_NPC",
      at: new Date(now - 8 * 60_000).toISOString(),
      ok: false,
      outcome: "Failed · Interception up",
    },
    {
      id: "hist-ok-1",
      action: "steal",
      targetLabel: "ParkingMeter_NPC",
      at: new Date(now - 25 * 60_000).toISOString(),
      ok: true,
      outcome: "+12 data",
    },
    {
      id: "hist-ok-2",
      action: "disinfo",
      targetLabel: "Nordhaven · Fintech",
      at: new Date(now - 55 * 60_000).toISOString(),
      ok: true,
      outcome: "↑0.042%",
    },
    {
      id: "hist-fail-2",
      action: "steal",
      targetLabel: "CityHallDesk",
      at: new Date(now - 95 * 60_000).toISOString(),
      ok: false,
      outcome: "Failed · Interception up",
    },
  ];
}

function baseAgent(
  slot: number,
  action: "steal" | "scam",
  risk: "easy" | "mid" | "hard",
  loot: number,
  activeJob: HackJobView | null,
): AiAgentView {
  const now = Date.now();
  return {
    id: `smoke-agent-${slot}`,
    slotIndex: slot,
    status: "active",
    action,
    riskBand: risk,
    durationDays: 30,
    prepaidCost: 500_000,
    runStartedAt: new Date(now - 3 * 86_400_000).toISOString(),
    runEndsAt: new Date(now + 12 * 86_400_000).toISOString(),
    stopReason: null,
    activeJob,
    pendingScamTargetLabel: null,
    runLootEvents: loot,
    history: sampleHistory(slot),
    notificationsEnabled: false,
    dataYieldLevel: 1,
    stealQtyMin: 14,
    stealQtyMax: 27,
    nextDataYieldCost: 9_000,
    nextDataYieldCostNow: 9_000,
  };
}

/**
 * DEV-only: `?smoke=ai-agents-viz`
 * Live lanes densify on loot successes; fail outcomes stream without density.
 */
export function AiAgentsVizSmoke() {
  // Start at 0 so sparse idle/start graphs are visible before densifying.
  const [lootSteal, setLootSteal] = useState(0);
  const [lootScam, setLootScam] = useState(0);
  const [lootBusy, setLootBusy] = useState(0);
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [tick, setTick] = useState(0);

  const stealJob = useMemo(
    () => job("steal_data", TARGETS[tick % TARGETS.length]!, 0.72, 2 * 3600_000),
    [tick],
  );
  const scamJob = useMemo(
    () =>
      job("scam", TARGETS[(tick + 2) % TARGETS.length]!, 0.55, 90 * 60_000),
    [tick],
  );
  const busyJob = useMemo(
    () =>
      job("steal_data", TARGETS[(tick + 4) % TARGETS.length]!, 0.88, 45 * 60_000),
    [tick],
  );

  const agents = useMemo(
    () => [
      baseAgent(1, "steal", "easy", lootSteal, stealJob),
      baseAgent(2, "scam", "mid", lootScam, scamJob),
      baseAgent(3, "steal", "hard", lootBusy, busyJob),
      {
        ...baseAgent(4, "scam", "hard", 0, null),
        status: "idle" as const,
        action: null,
        riskBand: null,
        durationDays: null,
        prepaidCost: null,
        runStartedAt: null,
        runEndsAt: null,
        activeJob: null,
        stopReason: "manual_stop",
        runLootEvents: 0,
      },
    ],
    [lootSteal, lootScam, lootBusy, stealJob, scamJob, busyJob],
  );

  useEffect(() => {
    let n = 0;
    const id = window.setInterval(() => {
      n += 1;
      setTick((t) => t + 1);
      const agentSlot = (n % 3) + 1;
      const kind: "STEAL" | "SCAM" =
        agentSlot === 2 ? "SCAM" : Math.random() < 0.55 ? "STEAL" : "SCAM";
      // Bias: more successes than fails so density climbs, but fails still show
      const ok = Math.random() < 0.62;
      const target = TARGETS[n % TARGETS.length]!;
      const stamp = new Date().toISOString().slice(11, 19);

      setOutcomes((prev) =>
        [
          {
            id: n,
            at: stamp,
            agent: agentSlot,
            kind,
            target,
            ok,
          },
          ...prev,
        ].slice(0, 24),
      );

      if (ok) {
        if (agentSlot === 1) setLootSteal((v) => Math.min(28, v + 1));
        else if (agentSlot === 2) setLootScam((v) => Math.min(28, v + 1));
        else setLootBusy((v) => Math.min(28, v + 1));
      }
    }, 1100);
    return () => window.clearInterval(id);
  }, []);

  const okCount = outcomes.filter((o) => o.ok).length;
  const failCount = outcomes.filter((o) => !o.ok).length;

  return (
    <div className={styles.shell} data-app="aiagents" data-smoke="ai-agents-viz">
      <header className={styles.header}>
        <div className={styles.brandBlock}>
          <p className={styles.brand}>DataCrawlers</p>
          <p className={styles.tagline}>
            Smoke · sparse start · loot grows nodes+casts · bait vs mesh
          </p>
        </div>
        <div className={styles.wallet}>
          <span className={styles.walletLabel}>Outcomes</span>
          <span className={styles.walletValue}>
            {okCount} ok · {failCount} fail
          </span>
        </div>
      </header>

      <div className={styles.body}>
        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>Live run log</h2>
          <p className={styles.panelCopy}>
            Successes grow node count and connections. Failures log without densifying.
          </p>
          <ul className={styles.smokeLog} aria-label="Run outcomes">
            {outcomes.length === 0 ? (
              <li className={styles.meta}>Waiting for first settle…</li>
            ) : (
              outcomes.map((o) => (
                <li
                  key={o.id}
                  className={o.ok ? styles.smokeOk : styles.smokeFail}
                >
                  <span className={styles.smokeTime}>{o.at}</span>
                  <span>
                    A{o.agent} · {o.kind} → {o.target}
                  </span>
                  <span>{o.ok ? "OK loot+" : "FAIL"}</span>
                </li>
              ))
            )}
          </ul>
        </section>

        <section className={styles.agentList} aria-label="Smoke agents">
          {agents.map((agent) => (
            <article key={agent.id} className={styles.agentCard}>
              <AgentWorkingLane agent={agent} />
              <div className={styles.agentHead}>
                <h3 className={styles.agentName}>Agent #{agent.slotIndex}</h3>
                <span
                  className={`${styles.badge} ${
                    agent.status === "active" ? styles.badgeActive : ""
                  }`}
                >
                  {agent.status}
                </span>
              </div>
              {agent.status === "active" ? (
                <ActiveAgentStatus
                  agent={agent}
                  busy={false}
                  hideStop
                  onRequestStop={() => undefined}
                />
              ) : (
                <p className={styles.meta}>
                  Idle · last stop:{" "}
                  {agent.stopReason?.replaceAll("_", " ") ?? "-"}
                </p>
              )}
              <AgentHistory history={agent.history ?? []} />
            </article>
          ))}
        </section>
      </div>
    </div>
  );
}

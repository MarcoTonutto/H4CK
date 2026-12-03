import { useCallback, useEffect, useMemo, useState } from "react";
import {
  aiAgentRunCost,
  type AiAgentAction,
  type AiAgentRiskBand,
  type AiAgentView,
  type AiAgentsStatusResponse,
} from "@h4ck/shared";
import {
  activateAiAgent,
  buyAiAgent,
  fetchAiAgents,
  stopAiAgent,
} from "../api/client";
import { BusyLabel, LoadingBlock, Skeleton } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./AiAgents.module.css";

interface Props {
  onClose: () => void;
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

type AgentVizMode = "idle" | "steal" | "scam";

function agentVizMode(agent: AiAgentView): AgentVizMode {
  if (agent.status !== "active" || !agent.action) return "idle";
  return agent.action;
}

/** Particle count grows with loot events on this agent's current run. */
function densityForLoot(mode: AgentVizMode, lootEvents: number): number {
  const loot = Math.max(0, Math.min(40, lootEvents));
  if (mode === "idle") return 2;
  return Math.min(28, 4 + loot * 3);
}

function seededOffset(seed: number, salt: number): number {
  const x = Math.sin(seed * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * One independent working lane per agent.
 * Steal = teal packet/exfil rain; scam = amber cash ticks; density = run loot.
 */
function AgentWorkingLane({ agent }: { agent: AiAgentView }) {
  const mode = agentVizMode(agent);
  const loot = agent.runLootEvents;
  const density = densityForLoot(mode, loot);

  const bits = useMemo(() => {
    const items: {
      left: string;
      top: string;
      delay: string;
      dur: string;
      size: string;
      kind: "a" | "b";
    }[] = [];
    for (let i = 0; i < density; i += 1) {
      const u = seededOffset(agent.slotIndex, i + 1);
      const v = seededOffset(agent.slotIndex, i + 17);
      const w = seededOffset(agent.slotIndex, i + 41);
      items.push({
        left: `${6 + u * 88}%`,
        top: `${10 + v * 70}%`,
        delay: `${w * 1.8}s`,
        dur: `${1.1 + u * 1.4}s`,
        size: `${5 + Math.floor(v * 7)}px`,
        kind: i % 3 === 0 ? "b" : "a",
      });
    }
    return items;
  }, [agent.slotIndex, density]);

  const streams = useMemo(() => {
    if (mode === "idle") return [];
    const n = Math.min(8, 1 + Math.floor(loot / 2) + (mode === "scam" ? 1 : 0));
    return Array.from({ length: n }, (_, i) => {
      const u = seededOffset(agent.slotIndex, i + 90);
      return {
        top: `${14 + ((i * 11 + u * 7) % 70)}%`,
        delay: `${i * 0.28 + u * 0.4}s`,
        width: `${36 + (i % 4) * 14}%`,
      };
    });
  }, [agent.slotIndex, loot, mode]);

  const label =
    mode === "idle"
      ? `A${agent.slotIndex} · STANDBY`
      : mode === "steal"
        ? `A${agent.slotIndex} · EXFIL · loot ${loot}`
        : `A${agent.slotIndex} · LURE · loot ${loot}`;

  return (
    <div
      className={`${styles.lane} ${
        mode === "steal"
          ? styles.laneSteal
          : mode === "scam"
            ? styles.laneScam
            : styles.laneIdle
      }`}
      aria-hidden="true"
      data-agent={agent.slotIndex}
      data-mode={mode}
      data-loot={loot}
    >
      <div className={styles.laneGrid} />
      {streams.map((s, i) => (
        <div
          key={`stream-${agent.id}-${i}`}
          className={styles.laneStream}
          style={{
            top: s.top,
            width: s.width,
            animationDelay: s.delay,
          }}
        />
      ))}
      {bits.map((bit, i) => (
        <div
          key={`bit-${agent.id}-${i}`}
          className={`${styles.laneBit} ${
            bit.kind === "b" ? styles.laneBitAlt : ""
          }`}
          style={{
            left: bit.left,
            top: bit.top,
            width: bit.size,
            height: bit.size,
            animationDelay: bit.delay,
            animationDuration: bit.dur,
          }}
        />
      ))}
      {mode === "scam" ? <div className={styles.laneWave} /> : null}
      {mode === "steal" ? <div className={styles.laneScan} /> : null}
      <p className={styles.laneLabel}>{label}</p>
    </div>
  );
}

/** Ops floor: separate animation per owned agent (not one shared mesh). */
function AgentsOpsBoard({ agents }: { agents: AiAgentView[] }) {
  if (agents.length === 0) {
    return (
      <div className={styles.opsEmpty} aria-hidden="true">
        <p className={styles.opsEmptyLabel}>OPS · no agents hired</p>
      </div>
    );
  }

  const active = agents.filter((a) => a.status === "active").length;
  return (
    <section className={styles.opsBoard} aria-label="Agent working lanes">
      <div className={styles.opsHead}>
        <span className={styles.opsTitle}>Working lanes</span>
        <span className={styles.opsMeta}>
          {active}/{agents.length} active · density rises on loot
        </span>
      </div>
      <div className={styles.opsGrid}>
        {agents.map((agent) => (
          <AgentWorkingLane key={agent.id} agent={agent} />
        ))}
      </div>
    </section>
  );
}

function ActivateForm({
  agent,
  busy,
  onActivate,
}: {
  agent: AiAgentView;
  busy: boolean;
  onActivate: (opts: {
    action: AiAgentAction;
    riskBand: AiAgentRiskBand;
    durationDays: number;
  }) => void;
}) {
  const [action, setAction] = useState<AiAgentAction>("steal");
  const [riskBand, setRiskBand] = useState<AiAgentRiskBand>("easy");
  const [durationDays, setDurationDays] = useState(3);
  const cost = aiAgentRunCost(durationDays);

  return (
    <div className={styles.formGrid}>
      <div className={styles.field}>
        <label htmlFor={`action-${agent.id}`}>Action</label>
        <select
          id={`action-${agent.id}`}
          value={action}
          disabled={busy}
          onChange={(e) => setAction(e.target.value as AiAgentAction)}
        >
          <option value="steal">Steal data</option>
          <option value="scam">Scam</option>
        </select>
      </div>
      <div className={styles.field}>
        <label htmlFor={`risk-${agent.id}`}>Risk band</label>
        <select
          id={`risk-${agent.id}`}
          value={riskBand}
          disabled={busy}
          onChange={(e) => setRiskBand(e.target.value as AiAgentRiskBand)}
        >
          <option value="easy">Easy</option>
          <option value="mid">Mid</option>
          <option value="hard">Hard</option>
        </select>
      </div>
      <div className={styles.field} style={{ gridColumn: "1 / -1" }}>
        <label htmlFor={`days-${agent.id}`}>
          Duration ·{" "}
          <span className={styles.rangeValue}>
            {durationDays} day{durationDays === 1 ? "" : "s"} · {formatMoney(cost)}
          </span>
        </label>
        <input
          id={`days-${agent.id}`}
          type="range"
          min={1}
          max={30}
          value={durationDays}
          disabled={busy}
          onChange={(e) => setDurationDays(Number(e.target.value))}
        />
      </div>
      <button
        type="button"
        className={styles.btn}
        disabled={busy}
        onClick={() => onActivate({ action, riskBand, durationDays })}
      >
        <BusyLabel busy={busy} idle="Activate prepaid run" pending="Starting…" />
      </button>
    </div>
  );
}

export function AiAgentsApp({ onClose }: Props) {
  const [data, setData] = useState<AiAgentsStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const status = await fetchAiAgents();
    setData(status);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    reload()
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load AI Agents",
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

  // Poll while any agent is active
  useEffect(() => {
    if (!data?.agents.some((a) => a.status === "active")) return;
    const t = window.setInterval(() => {
      void reload().catch(() => undefined);
    }, 5_000);
    return () => window.clearInterval(t);
  }, [data, reload]);

  async function onBuy() {
    if (busy) return;
    setBusy("buy");
    setError(null);
    try {
      await buyAiAgent();
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Buy failed");
    } finally {
      setBusy(null);
    }
  }

  async function onActivate(
    agentId: string,
    opts: {
      action: AiAgentAction;
      riskBand: AiAgentRiskBand;
      durationDays: number;
    },
  ) {
    if (busy) return;
    setBusy(`act-${agentId}`);
    setError(null);
    try {
      await activateAiAgent({ agentId, ...opts });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Activate failed");
    } finally {
      setBusy(null);
    }
  }

  async function onStop(agentId: string) {
    if (busy) return;
    setBusy(`stop-${agentId}`);
    setError(null);
    try {
      await stopAiAgent(agentId);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Stop failed");
    } finally {
      setBusy(null);
    }
  }

  const phase = resolveLoadPhase({
    loading,
    error,
    settled: data !== null,
    isEmpty: false,
  });

  return (
    <div
      className={styles.shell}
      data-app="aiagents"
      role="dialog"
      aria-modal="true"
    >
      <header className={styles.header}>
        <button
          type="button"
          className={styles.home}
          onClick={onClose}
          aria-label="Home"
          title="Home"
        >
          <svg
            className={styles.homeIcon}
            viewBox="0 0 24 24"
            width="18"
            height="18"
            aria-hidden="true"
            focusable="false"
          >
            <path
              fill="currentColor"
              d="M12 3.2 3.8 10.2c-.3.25-.3.7 0 .95l.7.6c.25.2.6.2.85 0L12 6.9l6.65 4.85c.25.2.6.2.85 0l.7-.6c.3-.25.3-.7 0-.95L12 3.2Z"
            />
            <path
              fill="currentColor"
              d="M6.5 11.2V19c0 .55.45 1 1 1h3.2v-4.2c0-.55.45-1 1-1h.6c.55 0 1 .45 1 1V20H17c.55 0 1-.45 1-1v-7.8l-6-4.4-5.5 4.4Z"
            />
          </svg>
        </button>
        <div className={styles.brandBlock}>
          <p className={styles.brand}>AI Agents</p>
          <p className={styles.tagline}>
            Parallel bots · heat ×{data?.constants.heatScale ?? 0.5}
          </p>
        </div>
        <div className={styles.wallet}>
          <span className={styles.walletLabel}>Funds</span>
          <span className={styles.walletValue}>
            {data ? formatMoney(data.money) : "—"}
          </span>
        </div>
      </header>

      <div className={styles.body}>
        {error ? <p className={styles.error}>{error}</p> : null}

        {phase === "loading" || phase === "idle" ? (
          <>
            <LoadingBlock label="Booting agent lanes…" size={18} />
            <Skeleton lines={4} tone="row" />
          </>
        ) : null}

        {data && !data.installed ? (
          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>Not installed</h2>
            <p className={styles.panelCopy}>
              Unlock AI Agents from Store to hire parallel steal/scam bots.
              Crawler tools land later.
            </p>
          </section>
        ) : null}

        {data?.installed ? (
          <>
            <AgentsOpsBoard agents={data.agents} />

            <section className={styles.panel}>
              <h2 className={styles.panelTitle}>Roster</h2>
              <p className={styles.panelCopy}>
                Own up to {data.maxAgents} agents. Idle is free. Activate a
                prepaid run (1–30 days). One job per active agent, plus your
                manual H4CK job.
              </p>
              <div className={styles.row}>
                <span className={styles.meta}>
                  {data.ownedCount}/{data.maxAgents} owned
                </span>
                {data.nextAgentCost != null ? (
                  <button
                    type="button"
                    className={styles.btn}
                    disabled={Boolean(busy) || data.policeLocked}
                    onClick={() => void onBuy()}
                  >
                    <BusyLabel
                      busy={busy === "buy"}
                      idle={`Buy agent · ${formatMoney(data.nextAgentCost)}`}
                      pending="Buying…"
                    />
                  </button>
                ) : (
                  <span className={styles.meta}>Roster full</span>
                )}
              </div>
              {data.memory.full ? (
                <p className={styles.panelCopy}>
                  Disk is full — steal runs will stop until you free space.
                </p>
              ) : null}
            </section>

            <section className={styles.agentList} aria-label="Agents">
              {data.agents.length === 0 ? (
                <div className={styles.panel}>
                  <p className={styles.panelCopy}>
                    No agents yet. Buy your first bot to start parallel ops.
                  </p>
                </div>
              ) : (
                data.agents.map((agent) => (
                  <article key={agent.id} className={styles.agentCard}>
                    <div className={styles.agentHead}>
                      <h3 className={styles.agentName}>
                        Agent #{agent.slotIndex}
                      </h3>
                      <span
                        className={`${styles.badge} ${
                          agent.status === "active" ? styles.badgeActive : ""
                        }`}
                      >
                        {agent.status}
                      </span>
                    </div>

                    {agent.status === "active" ? (
                      <>
                        <p className={styles.meta}>
                          {agent.action}/{agent.riskBand} ·{" "}
                          {agent.durationDays}d prepaid · loot{" "}
                          {agent.runLootEvents} · ends{" "}
                          {agent.runEndsAt
                            ? new Date(agent.runEndsAt).toISOString().slice(0, 16)
                            : "—"}
                          Z
                        </p>
                        {agent.activeJob ? (
                          <p className={styles.jobLine}>
                            JOB ·{" "}
                            {agent.activeJob.hackType === "steal_data"
                              ? "STEAL"
                              : "SCAM"}{" "}
                            → {agent.activeJob.targetLabel} ·{" "}
                            {Math.round(agent.activeJob.successChance * 100)}%
                          </p>
                        ) : (
                          <p className={styles.meta}>Queuing next job…</p>
                        )}
                        {agent.pendingScamTargetLabel ? (
                          <p className={styles.meta}>
                            Steal-easy → scam {agent.pendingScamTargetLabel}
                          </p>
                        ) : null}
                        <button
                          type="button"
                          className={`${styles.btn} ${styles.btnDanger}`}
                          disabled={Boolean(busy)}
                          onClick={() => void onStop(agent.id)}
                        >
                          <BusyLabel
                            busy={busy === `stop-${agent.id}`}
                            idle="Stop run"
                            pending="Stopping…"
                          />
                        </button>
                      </>
                    ) : (
                      <>
                        {agent.stopReason ? (
                          <p className={styles.meta}>
                            Last stop: {agent.stopReason.replaceAll("_", " ")}
                          </p>
                        ) : (
                          <p className={styles.meta}>Idle · ready to activate</p>
                        )}
                        <ActivateForm
                          agent={agent}
                          busy={Boolean(busy) || data.policeLocked}
                          onActivate={(opts) => void onActivate(agent.id, opts)}
                        />
                      </>
                    )}
                  </article>
                ))
              )}
            </section>
          </>
        ) : null}
      </div>
    </div>
  );
}

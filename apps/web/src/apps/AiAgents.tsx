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

/** Compact remaining duration: `3d 5h 12m` / `2h 30m` / `45m`. */
function formatRemaining(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0m";
  const totalMin = Math.max(0, Math.floor(ms / 60_000));
  const days = Math.floor(totalMin / (60 * 24));
  const hours = Math.floor((totalMin % (60 * 24)) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${Math.max(1, mins)}m`;
}

function useNowMs(active: boolean, periodMs = 15_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), periodMs);
    return () => window.clearInterval(t);
  }, [active, periodMs]);
  return now;
}

function IconMode({ action }: { action: AiAgentAction }) {
  if (action === "scam") {
    // Fishing hook — lure/scam; avoids the old coin stack that read as "8".
    return (
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <path
          fill="currentColor"
          fillRule="evenodd"
          d="M8.6 1.5h1.6v1.3H11c1.3 0 2.3 1 2.3 2.3 0 .9-.5 1.7-1.3 2.1l1.5 1.5-1.1 1.1-1.8-1.8H10v4.1c0 1.8-1.5 3.2-3.3 3.2S3.4 13.9 3.4 12.1V10h1.5v2.1c0 .9.8 1.7 1.8 1.7s1.8-.8 1.8-1.7V5.4H8.6c-.2 0-.4-.1-.4-.3V2.9c0-.8.6-1.4 1.4-1.4Zm1.4 2.8V6h.7c.5 0 .9-.4.9-.9s-.4-.9-.9-.9h-.7Z"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path
        fill="currentColor"
        d="M2.5 3.2h11v2.1H2.5V3.2Zm0 3.6h11v6c0 .6-.4 1-1 1h-9c-.6 0-1-.4-1-1v-6Zm2.2 1.4v3.2h1.6V8.2H4.7Zm3.1 0v3.2h1.6V8.2H7.8Zm3.1 0v3.2H12.5V8.2h-1.6Z"
      />
    </svg>
  );
}

function IconRisk({ risk }: { risk: AiAgentRiskBand }) {
  const fill =
    risk === "hard" ? "#e85d4c" : risk === "mid" ? "#f0a202" : "#5dde8a";
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path
        fill={fill}
        d="M8 1.4 13.2 3.2v4.1c0 3.3-2.1 5.6-5.2 6.8C4.9 12.9 2.8 10.6 2.8 7.3V3.2L8 1.4Z"
      />
    </svg>
  );
}

function IconCrosshair() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path
        fill="currentColor"
        d="M8 1.2a.7.7 0 0 1 .7.7v1.35a5.1 5.1 0 0 1 4.05 4.05H14.1a.7.7 0 1 1 0 1.4h-1.35a5.1 5.1 0 0 1-4.05 4.05V14.1a.7.7 0 1 1-1.4 0v-1.35A5.1 5.1 0 0 1 3.25 8.7H1.9a.7.7 0 1 1 0-1.4h1.35A5.1 5.1 0 0 1 7.3 3.25V1.9a.7.7 0 0 1 .7-.7Zm0 3.3A3.5 3.5 0 1 0 8 11.5 3.5 3.5 0 0 0 8 4.5Zm0 2a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Z"
      />
    </svg>
  );
}

function IconLoot() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path
        fill="currentColor"
        d="M3.2 5.2h9.6l.8 8.2H2.4l.8-8.2Zm2.1-2.4h5.4l.7 1.6H4.6l.7-1.6Z"
      />
    </svg>
  );
}

function IconClock() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path
        fill="currentColor"
        d="M8 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Zm0 1.4a5.1 5.1 0 1 1 0 10.2A5.1 5.1 0 0 1 8 2.9Zm-.6 1.8h1.2v3.1l2.2 1.3-.6 1-2.8-1.6V4.7Z"
      />
    </svg>
  );
}

/** Exported for DEV smoke (`?smoke=ai-agents-viz`). */
export function ActiveAgentStatus({
  agent,
  busy,
  onRequestStop,
  hideStop = false,
}: {
  agent: AiAgentView;
  busy: boolean;
  onRequestStop: () => void;
  hideStop?: boolean;
}) {
  const now = useNowMs(true);
  const runLeft = agent.runEndsAt
    ? formatRemaining(new Date(agent.runEndsAt).getTime() - now)
    : "—";
  const jobLeft = agent.activeJob
    ? formatRemaining(new Date(agent.activeJob.endsAt).getTime() - now)
    : null;
  const jobType =
    agent.activeJob?.hackType === "scam"
      ? "SCAM"
      : agent.activeJob
        ? "STEAL"
        : null;

  return (
    <>
      <div className={styles.statusRow} role="group" aria-label="Run status">
        <span
          className={styles.chip}
          title={`Mode: ${agent.action ?? "—"}`}
        >
          {agent.action ? <IconMode action={agent.action} /> : null}
          <span>{agent.action ?? "—"}</span>
        </span>
        {agent.riskBand ? (
          <span
            className={`${styles.chip} ${styles.chipIcon}`}
            title={`Risk: ${agent.riskBand}`}
            aria-label={`Risk ${agent.riskBand}`}
          >
            <IconRisk risk={agent.riskBand} />
          </span>
        ) : null}
        <span className={styles.chip} title="Run duration">
          <span>{agent.durationDays ?? "—"}d</span>
        </span>
        <span className={styles.chip} title="Loot this run">
          <IconLoot />
          <span>{agent.runLootEvents}</span>
        </span>
        <span className={styles.chip} title="Time remaining on this run">
          <IconClock />
          <span>{runLeft}</span>
        </span>
      </div>

      {agent.activeJob && jobType ? (
        <p className={styles.objective} title="Current objective">
          <span className={styles.objectiveIcon} aria-hidden="true">
            <IconCrosshair />
          </span>
          <span className={styles.objectiveBody}>
            {jobType} → {agent.activeJob.targetLabel}
            <span className={styles.objectiveSep}>|</span>
            {Math.round(agent.activeJob.successChance * 100)}%
            <span className={styles.objectiveSep}>|</span>
            {jobLeft}
          </span>
        </p>
      ) : (
        <p className={styles.meta}>Queuing next job…</p>
      )}

      {hideStop ? null : (
        <button
          type="button"
          className={`${styles.btn} ${styles.btnDanger}`}
          disabled={busy}
          onClick={onRequestStop}
        >
          Stop run
        </button>
      )}
    </>
  );
}

function StopConfirmModal({
  agent,
  busy,
  onCancel,
  onConfirm,
}: {
  agent: AiAgentView;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      className={styles.modalBackdrop}
      role="presentation"
      onClick={onCancel}
    >
      <div
        className={styles.modal}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="aa-stop-title"
        aria-describedby="aa-stop-desc"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="aa-stop-title" className={styles.modalTitle}>
          Stop Agent #{agent.slotIndex}?
        </h2>
        <p id="aa-stop-desc" className={styles.modalCopy}>
          Time already paid is spent. Stopping now cancels the run and you will{" "}
          <strong>not be refunded</strong>.
        </p>
        <div className={styles.modalActions}>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnGhost}`}
            disabled={busy}
            onClick={onCancel}
          >
            Keep running
          </button>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnDanger}`}
            disabled={busy}
            onClick={onConfirm}
          >
            <BusyLabel
              busy={busy}
              idle="Stop without refund"
              pending="Stopping…"
            />
          </button>
        </div>
      </div>
    </div>
  );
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
/** Exported for DEV smoke (`?smoke=ai-agents-viz`). */
export function AgentWorkingLane({ agent }: { agent: AiAgentView }) {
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
        <BusyLabel busy={busy} idle="Activate run" pending="Starting…" />
      </button>
    </div>
  );
}

export function AiAgentsApp({ onClose }: Props) {
  const [data, setData] = useState<AiAgentsStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [stopConfirmId, setStopConfirmId] = useState<string | null>(null);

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

  async function onStopConfirmed(agentId: string) {
    if (busy) return;
    setBusy(`stop-${agentId}`);
    setError(null);
    try {
      await stopAiAgent(agentId);
      setStopConfirmId(null);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Stop failed");
    } finally {
      setBusy(null);
    }
  }

  const stopConfirmAgent =
    stopConfirmId && data
      ? (data.agents.find((a) => a.id === stopConfirmId) ?? null)
      : null;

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
            <section className={styles.panel}>
              <h2 className={styles.panelTitle}>Roster</h2>
              <p className={styles.panelCopy}>
                Own up to {data.maxAgents} agents. Idle is free. Activate a run
                (1–30 days). One job per active agent, plus your manual H4CK
                job. Working lane density rises on loot.
              </p>
              <div className={styles.row}>
                <span className={styles.meta}>
                  {data.ownedCount}/{data.maxAgents} owned
                </span>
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
                    No agents yet. Buy your first bot below to start parallel
                    ops.
                  </p>
                </div>
              ) : (
                data.agents.map((agent) => (
                  <article key={agent.id} className={styles.agentCard}>
                    <AgentWorkingLane agent={agent} />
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
                      <ActiveAgentStatus
                        agent={agent}
                        busy={Boolean(busy)}
                        onRequestStop={() => setStopConfirmId(agent.id)}
                      />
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

              <div className={styles.buyFooter}>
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
                  <span className={styles.meta}>Roster full · {data.maxAgents}/{data.maxAgents}</span>
                )}
              </div>
            </section>
          </>
        ) : null}
      </div>

      {stopConfirmAgent ? (
        <StopConfirmModal
          agent={stopConfirmAgent}
          busy={busy === `stop-${stopConfirmAgent.id}`}
          onCancel={() => {
            if (busy) return;
            setStopConfirmId(null);
          }}
          onConfirm={() => void onStopConfirmed(stopConfirmAgent.id)}
        />
      ) : null}
    </div>
  );
}

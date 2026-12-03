import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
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

function seededOffset(seed: number, salt: number): number {
  const x = Math.sin(seed * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

type GraphNode = {
  id: string;
  x: number;
  y: number;
  delay: string;
  dur: string;
  phase: "ok" | "warn" | "hot";
};

type GraphEdge = {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  delay: string;
  dur: string;
  reverse?: boolean;
};

type GraphPacket = {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  delay: string;
  dur: string;
  reverse?: boolean;
};

/** Caps loot so density keeps climbing early, then plateaus. */
function clampLoot(lootEvents: number): number {
  return Math.max(0, Math.min(40, lootEvents));
}

type LaneSize = { w: number; h: number };

/**
 * Steal = left→right mesh pipeline (square nodes, hop packets).
 * Scam = wide elliptical hub/spoke lure (round nodes, out lure + inbound cash).
 * Idle = sparse dormant chain. Density scales with run loot events.
 * Coordinates are in CSS pixels of the measured lane SVG box (1:1, no stretch).
 */
function buildStealGraph(
  slot: number,
  loot: number,
  size: LaneSize,
): { nodes: GraphNode[]; edges: GraphEdge[]; packets: GraphPacket[] } {
  const L = clampLoot(loot);
  const w = Math.max(200, size.w);
  const h = Math.max(48, size.h);
  const padX = 12;
  const padY = 10;
  const cols = Math.min(
    14,
    6 + Math.floor(w / 90) + Math.min(4, Math.floor(L / 3)),
  );
  const rows = Math.min(4, 3 + Math.min(1, Math.floor(L / 8)));
  const nodes: GraphNode[] = [];
  const byKey = new Map<string, GraphNode>();

  for (let c = 0; c < cols; c += 1) {
    for (let r = 0; r < rows; r += 1) {
      const u = seededOffset(slot, c * 11 + r + 3);
      const v = seededOffset(slot, c * 7 + r * 13 + 5);
      const x =
        padX +
        (c / Math.max(1, cols - 1)) * (w - padX * 2) +
        (u - 0.5) * 6;
      const y =
        padY +
        (r / Math.max(1, rows - 1)) * (h - padY * 2) +
        (v - 0.5) * 4;
      const phase: GraphNode["phase"] =
        u < 0.16 ? "hot" : u < 0.4 ? "warn" : "ok";
      const node: GraphNode = {
        id: `n-${c}-${r}`,
        x,
        y,
        delay: `${(c * 0.08 + r * 0.14 + u * 0.4).toFixed(2)}s`,
        dur: `${1.2 + v * 0.9}s`,
        phase,
      };
      nodes.push(node);
      byKey.set(`${c},${r}`, node);
    }
  }

  const edges: GraphEdge[] = [];
  const packets: GraphPacket[] = [];
  let e = 0;
  for (let c = 0; c < cols - 1; c += 1) {
    for (let r = 0; r < rows; r += 1) {
      const a = byKey.get(`${c},${r}`)!;
      const b = byKey.get(`${c + 1},${r}`)!;
      const delay = `${(e * 0.09 + seededOffset(slot, e + 20) * 0.35).toFixed(2)}s`;
      const dur = `${0.7 + seededOffset(slot, e + 40) * 0.55}s`;
      edges.push({
        id: `e-h-${c}-${r}`,
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        delay,
        dur,
      });
      packets.push({
        id: `p-h-${c}-${r}`,
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        delay,
        dur,
      });
      e += 1;
      if (L >= 2 && r < rows - 1 && seededOffset(slot, c * 9 + r + 70) > 0.28) {
        const d = byKey.get(`${c + 1},${r + 1}`)!;
        const dDelay = `${(e * 0.09 + 0.15).toFixed(2)}s`;
        edges.push({
          id: `e-d-${c}-${r}`,
          x1: a.x,
          y1: a.y,
          x2: d.x,
          y2: d.y,
          delay: dDelay,
          dur: "0.95s",
        });
        if (L >= 4) {
          packets.push({
            id: `p-d-${c}-${r}`,
            x1: a.x,
            y1: a.y,
            x2: d.x,
            y2: d.y,
            delay: dDelay,
            dur: "0.9s",
          });
        }
        e += 1;
      }
    }
  }
  for (let c = 0; c < cols; c += 1) {
    for (let r = 0; r < rows - 1; r += 1) {
      if (seededOffset(slot, c * 5 + r + 90) < 0.25 && L < 1) continue;
      const a = byKey.get(`${c},${r}`)!;
      const b = byKey.get(`${c},${r + 1}`)!;
      edges.push({
        id: `e-v-${c}-${r}`,
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        delay: `${(0.2 + c * 0.06).toFixed(2)}s`,
        dur: "1.35s",
      });
    }
  }

  const extra = Math.min(18, 2 + L);
  for (let i = 0; i < extra; i += 1) {
    const c = i % Math.max(1, cols - 1);
    const r = Math.floor(seededOffset(slot, i + 110) * rows) % rows;
    const a = byKey.get(`${c},${r}`)!;
    const b = byKey.get(`${c + 1},${r}`)!;
    packets.push({
      id: `p-x-${i}`,
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      delay: `${(i * 0.12 + 0.05).toFixed(2)}s`,
      dur: `${0.55 + seededOffset(slot, i + 130) * 0.5}s`,
    });
  }

  return { nodes, edges, packets };
}

function buildScamGraph(
  slot: number,
  loot: number,
  size: LaneSize,
): { nodes: GraphNode[]; edges: GraphEdge[]; packets: GraphPacket[] } {
  const L = clampLoot(loot);
  const w = Math.max(200, size.w);
  const h = Math.max(48, size.h);
  const cx = w * 0.5;
  const cy = h * 0.48;
  const spokes = 6 + Math.min(10, Math.floor(L * 0.7) + Math.floor(w / 140));
  const rings = L >= 6 ? 2 : 1;
  const rx0 = Math.min(w * 0.46, w * (0.3 + Math.min(0.14, L * 0.012)));
  const ry0 = Math.min(h * 0.4, 20 + Math.min(12, L));
  const nodes: GraphNode[] = [
    {
      id: "hub",
      x: cx,
      y: cy,
      delay: "0s",
      dur: "1.1s",
      phase: "warn",
    },
  ];
  const edges: GraphEdge[] = [];
  const packets: GraphPacket[] = [];

  for (let ring = 0; ring < rings; ring += 1) {
    const rx = ring === 0 ? rx0 : rx0 * 0.55;
    const ry = ring === 0 ? ry0 : ry0 * 0.55;
    const count =
      ring === 0 ? spokes : Math.max(5, Math.floor(spokes * 0.55));
    for (let i = 0; i < count; i += 1) {
      const ang =
        -Math.PI / 2 +
        (i / count) * Math.PI * 2 +
        seededOffset(slot, ring * 40 + i) * 0.1;
      const x = cx + Math.cos(ang) * rx;
      const y = cy + Math.sin(ang) * ry;
      const u = seededOffset(slot, ring * 20 + i + 8);
      const phase: GraphNode["phase"] =
        u < 0.2 ? "hot" : u < 0.52 ? "warn" : "ok";
      const node: GraphNode = {
        id: `m-${ring}-${i}`,
        x,
        y,
        delay: `${(i * 0.08 + ring * 0.2).toFixed(2)}s`,
        dur: `${1.0 + u * 0.8}s`,
        phase,
      };
      nodes.push(node);

      const delay = `${(i * 0.11 + ring * 0.15).toFixed(2)}s`;
      edges.push({
        id: `spoke-${ring}-${i}`,
        x1: cx,
        y1: cy,
        x2: x,
        y2: y,
        delay,
        dur: `${0.9 + u * 0.5}s`,
      });
      packets.push({
        id: `lure-${ring}-${i}`,
        x1: cx,
        y1: cy,
        x2: x,
        y2: y,
        delay,
        dur: `${1.0 + u * 0.45}s`,
      });
      packets.push({
        id: `cash-${ring}-${i}`,
        x1: x,
        y1: y,
        x2: cx,
        y2: cy,
        delay: `${(i * 0.11 + 0.4 + ring * 0.15).toFixed(2)}s`,
        dur: `${1.1 + u * 0.4}s`,
        reverse: true,
      });
    }
  }

  if (L >= 2) {
    const marks = nodes.filter((n) => n.id.startsWith("m-0-"));
    for (let i = 0; i < marks.length; i += 1) {
      const a = marks[i]!;
      const b = marks[(i + 1) % marks.length]!;
      edges.push({
        id: `ring-${i}`,
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        delay: `${(0.15 + i * 0.06).toFixed(2)}s`,
        dur: "1.55s",
      });
    }
  }

  // Cross-links for denser web at higher loot
  if (L >= 8) {
    const marks = nodes.filter((n) => n.id.startsWith("m-0-"));
    const step = Math.max(2, Math.floor(marks.length / 4));
    for (let i = 0; i < marks.length; i += step) {
      const a = marks[i]!;
      const b = marks[(i + step) % marks.length]!;
      edges.push({
        id: `web-${i}`,
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        delay: `${(0.3 + i * 0.05).toFixed(2)}s`,
        dur: "1.7s",
      });
    }
  }

  return { nodes, edges, packets };
}

function buildIdleGraph(
  slot: number,
  size: LaneSize,
): { nodes: GraphNode[]; edges: GraphEdge[]; packets: GraphPacket[] } {
  const w = Math.max(200, size.w);
  const h = Math.max(48, size.h);
  const count = 4;
  const nodes: GraphNode[] = [];
  for (let i = 0; i < count; i += 1) {
    const u = seededOffset(slot, i + 2);
    const v = seededOffset(slot, i + 19);
    nodes.push({
      id: `idle-${i}`,
      x: 24 + (i / Math.max(1, count - 1)) * (w - 48) + (u - 0.5) * 8,
      y: h * 0.45 + (v - 0.5) * 10,
      delay: `${(i * 0.35).toFixed(2)}s`,
      dur: "2.4s",
      phase: "ok",
    });
  }
  const edges: GraphEdge[] = [];
  for (let i = 0; i < nodes.length - 1; i += 1) {
    const a = nodes[i]!;
    const b = nodes[i + 1]!;
    edges.push({
      id: `idle-e-${i}`,
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      delay: `${(i * 0.4).toFixed(2)}s`,
      dur: "2.8s",
    });
  }
  return { nodes, edges, packets: [] };
}

/**
 * One independent working lane per agent.
 * Steal = teal L→R mesh exfil; scam = amber hub/spoke lure; density = run loot.
 */
/** Exported for DEV smoke (`?smoke=ai-agents-viz`). */
export function AgentWorkingLane({ agent }: { agent: AiAgentView }) {
  const mode = agentVizMode(agent);
  const loot = agent.runLootEvents;
  const laneRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<LaneSize>({ w: 640, h: 72 });

  useEffect(() => {
    const el = laneRef.current;
    if (!el) return;
    const apply = (w: number, h: number) => {
      const nextW = Math.max(160, Math.round(w));
      const nextH = Math.max(48, Math.round(h));
      setSize((prev) =>
        prev.w === nextW && prev.h === nextH ? prev : { w: nextW, h: nextH },
      );
    };
    apply(el.clientWidth, el.clientHeight);
    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      apply(entry.contentRect.width, entry.contentRect.height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const graph = useMemo(() => {
    // Reserve bottom strip for the label inside the measured box
    const graphSize = { w: size.w, h: Math.max(48, size.h - 22) };
    if (mode === "steal") return buildStealGraph(agent.slotIndex, loot, graphSize);
    if (mode === "scam") return buildScamGraph(agent.slotIndex, loot, graphSize);
    return buildIdleGraph(agent.slotIndex, graphSize);
  }, [agent.slotIndex, loot, mode, size.h, size.w]);

  const label =
    mode === "idle"
      ? `A${agent.slotIndex} · STANDBY`
      : mode === "steal"
        ? `A${agent.slotIndex} · EXFIL · loot ${loot}`
        : `A${agent.slotIndex} · LURE · loot ${loot}`;

  const nodeR = mode === "scam" ? 4 : 0;
  const hubR = 6;
  const packetR = mode === "scam" ? 2.6 : 2.2;
  const square = 6;

  return (
    <div
      ref={laneRef}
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
      <svg
        className={styles.laneSvg}
        viewBox={`0 0 ${size.w} ${Math.max(48, size.h - 22)}`}
        width={size.w}
        height={Math.max(48, size.h - 22)}
        preserveAspectRatio="xMidYMid meet"
      >
        {graph.edges.map((edge) => (
          <line
            key={edge.id}
            className={styles.laneEdge}
            x1={edge.x1}
            y1={edge.y1}
            x2={edge.x2}
            y2={edge.y2}
            style={{
              animationDelay: edge.delay,
              animationDuration: edge.dur,
            }}
          />
        ))}
        {graph.packets.map((pkt) => (
          <circle
            key={pkt.id}
            className={`${styles.lanePacket} ${
              pkt.reverse ? styles.lanePacketReturn : ""
            }`}
            r={packetR}
          >
            <animateMotion
              dur={pkt.dur}
              begin={pkt.delay}
              repeatCount="indefinite"
              path={`M${pkt.x1.toFixed(1)},${pkt.y1.toFixed(1)} L${pkt.x2.toFixed(1)},${pkt.y2.toFixed(1)}`}
            />
            <animate
              attributeName="opacity"
              values="0;1;1;0"
              keyTimes="0;0.08;0.9;1"
              dur={pkt.dur}
              begin={pkt.delay}
              repeatCount="indefinite"
            />
          </circle>
        ))}
        {graph.nodes.map((node) =>
          mode === "scam" ? (
            <circle
              key={node.id}
              className={`${styles.laneNode} ${styles.laneNodeRound} ${
                node.phase === "hot"
                  ? styles.laneNodeHot
                  : node.phase === "warn"
                    ? styles.laneNodeWarn
                    : styles.laneNodeOk
              } ${node.id === "hub" ? styles.laneNodeHub : ""}`}
              cx={node.x}
              cy={node.y}
              r={node.id === "hub" ? hubR : nodeR}
              style={{
                animationDelay: node.delay,
                animationDuration: node.dur,
              }}
            />
          ) : (
            <rect
              key={node.id}
              className={`${styles.laneNode} ${styles.laneNodeSquare} ${
                node.phase === "hot"
                  ? styles.laneNodeHot
                  : node.phase === "warn"
                    ? styles.laneNodeWarn
                    : styles.laneNodeOk
              }`}
              x={node.x - square / 2}
              y={node.y - square / 2}
              width={square}
              height={square}
              style={{
                animationDelay: node.delay,
                animationDuration: node.dur,
              }}
            />
          ),
        )}
      </svg>
      {mode === "steal" ? <div className={styles.laneScan} /> : null}
      {mode === "scam" ? <div className={styles.laneRingPulse} /> : null}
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

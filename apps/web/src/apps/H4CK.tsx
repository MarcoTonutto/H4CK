import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AiAgentView,
  DisinfoDirection,
  H4ckHistoryEntry,
  H4ckHistoryOrigin,
  H4ckStatusResponse,
  HackJobView,
  HackTarget,
  HackTargetCategory,
  HackType,
  IndustrySectorId,
  TargetKind,
} from "@h4ck/shared";
import {
  H4CK_HISTORY_PAGE_DEFAULT,
  BLOCK_SERVICES_COST,
  BLOCK_SERVICES_INCOME_REDUCTION_PCT,
  COUNTER_HACK_DURATION_ADD,
  COUNTER_HACK_JOB_MS,
  COUNTER_HACK_SUCCESS_CHANCE,
  COUNTER_HACK_SUCCESS_DELTA_PP,
  COUNTER_HACK_SUCCESS_FLOOR,
  ELECTORAL_DISINFO_SHIFT_MULT,
  ELECTORAL_INTERFERENCE_COST,
  formatNationPowerLabel,
  HIDDEN_PORT_COST,
  HIDDEN_PORT_DURATION_MULT,
  HIDDEN_PORT_SUCCESS_CHANCE_CAP,
  HIDDEN_PORT_SUCCESS_DELTA_PP,
  SABOTAGE_COST,
  SABOTAGE_INCOME_REDUCTION_PCT,
  SABOTAGE_PACKETS_CONSUMED,
  INDUSTRY_SECTOR_LIST,
  SCAM_DURATION_MAX_MINUTES,
  SCAM_DURATION_MIN_MINUTES,
  SCAM_PACKETS_FOR_CAP,
  SCAM_PCT_CAP,
  SCAM_PCT_MIN,
  SPY_SUCCESS_BONUS,
  SPY_SUCCESS_CHANCE_CAP,
  scamPctFromPackets,
} from "@h4ck/shared";
import {
  buyParallelThreads,
  cancelHack,
  fetchAiAgents,
  fetchH4ck,
  fetchH4ckHistory,
  forceCompleteHack,
  searchH4ckTargets,
  startHack,
} from "../api/client";
import { EntityName } from "../components/EntityName";
import { ModalOverlay } from "../components/ModalOverlay";
import { SubjectName } from "../components/SubjectName";
import { BusyLabel, LoadingBlock, Skeleton } from "../components/Loading";
import { formatMoney } from "../lib/formatMoney";
import {
  gateH4ckDeepLink,
  matchDeepLinkTarget,
  type H4ckDeepLinkTarget,
} from "../lib/h4ckDeepLink";
import {
  dataHeldOnTarget,
  typeAvailability,
} from "../lib/h4ckTypeAvailability";
import {
  normalizeTargetSearchQuery,
  shouldFetchTargetSearch,
} from "../lib/h4ckTargetSearch";
import {
  INTERCEPTION_FAIL_HINT,
  INTERCEPTION_FIRST_TIP,
  INTERCEPTION_HIGH_HINT,
  INTERCEPTION_HIGH_PCT,
  INTERCEPTION_LABEL,
  INTERCEPTION_TOOLTIP,
  hasSeenInterceptionIntro,
  markInterceptionIntroSeen,
} from "../lib/interceptionUi";
import { resolveLoadPhase } from "../lib/loadState";
import { HackEstimateIcons } from "./HackEstimateIcons";
import { HackJobViz } from "./HackJobViz";
import styles from "./H4CK.module.css";

export type { H4ckDeepLinkTarget };

interface Props {
  onClose: () => void;
  /** Prefill target from UserFaces Hack button; opens on type step. */
  initialTarget?: H4ckDeepLinkTarget | null;
}

type WizardStep = "target" | "type" | "product" | "confirm";

function formatScamTakePercent(fraction: number): string {
  const percent = fraction * 100;
  if (!(percent > 0)) return "0%";
  if (percent < 1) return `${percent.toFixed(2)}%`;
  const one = percent.toFixed(1);
  return `${one.endsWith(".0") ? one.slice(0, -2) : one}%`;
}

function outcomeLabel(status: string): string {
  if (status === "succeeded") return "Succeeded";
  if (status === "failed") return "Failed";
  if (status === "cancelled_by_police") return "Cancelled by police";
  if (status === "cancelled") return "Cancelled";
  return status;
}

/** Exported for DEV smoke (`?smoke=mobile-shell`) if needed later. */
export function CancelHackConfirmModal({
  job,
  busy,
  onKeep,
  onConfirm,
}: {
  job: HackJobView;
  busy: boolean;
  onKeep: () => void;
  onConfirm: () => void;
}) {
  const money = Math.max(0, Math.floor(job.moneyCost ?? 0));
  const reserved = Math.max(0, Math.floor(job.reservedPacketQty ?? 0));
  return (
    <ModalOverlay
      onBackdropClick={busy ? undefined : onKeep}
      backdropClassName={styles.modalTint}
    >
      <div
        className={styles.modal}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="h4ck-cancel-title"
        aria-describedby="h4ck-cancel-desc"
      >
        <h2 id="h4ck-cancel-title" className={styles.modalTitle}>
          Cancel this hack?
        </h2>
        <p id="h4ck-cancel-desc" className={styles.modalCopy}>
          Cancelling refunds everything paid to start it
          {money > 0
            ? ` (${formatMoney(money)} money)`
            : ""}
          {reserved > 0
            ? `${money > 0 ? " and" : ""} releases ${reserved} reserved data`
            : ""}
          . The target is untouched and you gain no heat, as if the hack never
          started.
        </p>
        <div className={styles.modalActions}>
          <button
            type="button"
            className={`${styles.modalBtn} ${styles.modalBtnGhost}`}
            disabled={busy}
            onClick={onKeep}
          >
            Keep running
          </button>
          <button
            type="button"
            className={`${styles.modalBtn} ${styles.modalBtnDanger}`}
            disabled={busy}
            onClick={onConfirm}
          >
            <BusyLabel
              busy={busy}
              idle="Cancel and refund"
              pending="Cancelling…"
            />
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
}

function formatHistoryWhen(iso: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "-";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatHistoryDuration(ms: number | null): string {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return "-";
  const totalSec = Math.max(0, Math.round(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

function formatHistoryResult(entry: H4ckHistoryEntry): string {
  const result = entry.result;
  if (entry.status === "cancelled_by_police") return "Cancelled by police";
  if (entry.status === "cancelled") {
    const refunded =
      result && typeof result.refundedMoney === "number"
        ? result.refundedMoney
        : entry.moneyCost;
    return refunded > 0
      ? `Cancelled · refunded ${new Intl.NumberFormat("en-US").format(refunded)}`
      : "Cancelled · full refund";
  }
  if (entry.status === "failed") {
    if (result && typeof result.reason === "string" && result.reason.trim()) {
      return result.reason;
    }
    return "Failed";
  }
  if (!result || result.ok !== true) return "Success";
  if (entry.hackType === "steal_data" && typeof result.qty === "number") {
    return `+${result.qty} data`;
  }
  if (entry.hackType === "scam" && typeof result.amount === "number") {
    return `+${new Intl.NumberFormat("en-US").format(result.amount)} money`;
  }
  if (entry.hackType === "disinfo" && typeof result.shiftPct === "number") {
    const dir = result.direction === "down" ? "down" : "up";
    return `Preference ${dir} ${Number(result.shiftPct).toFixed(3)}%`;
  }
  if (entry.hackType === "spy") return "Intel unlocked";
  if (entry.hackType === "hidden_port") return "Port planted";
  if (entry.hackType === "sabotage") return "Income cut";
  if (entry.hackType === "block_services") return "Services blocked";
  if (entry.hackType === "electoral_interference") return "Buff active";
  if (entry.hackType === "counter_hack") {
    return result.alreadyActive === true ? "Already shielded" : "Shield active";
  }
  return "Success";
}

function hackTypeLabel(t: HackType): string {
  if (t === "steal_data") return "Steal data";
  if (t === "scam") return "Scam";
  if (t === "spy") return "Spy";
  if (t === "hidden_port") return "Hidden Port";
  if (t === "sabotage") return "Sabotage";
  if (t === "block_services") return "Block Services";
  if (t === "electoral_interference") return "Electoral Interference";
  if (t === "counter_hack") return "Counter-hack";
  return "Disinfo";
}

const TARGET_CATEGORIES: Array<{
  id: HackTargetCategory;
  label: string;
}> = [
  { id: "person", label: "Person" },
  { id: "company", label: "Company" },
  { id: "nation", label: "Nation" },
];

function kindUiLabel(kind: TargetKind): string {
  switch (kind) {
    case "player":
      return "Player";
    case "npc":
      return "Person";
    case "company":
      return "Company";
    case "state":
      return "Nation";
    default:
      return kind;
  }
}

function formatHours(hours: number): string {
  if (hours >= 1) return `~${hours}h`;
  return `~${Math.round(hours * 60)}m`;
}

/** Two-line target row: name on line 1; icons, kind, badges on line 2. */
function TargetRowButton({
  target: t,
  selected,
  onSelect,
  showPower = false,
  forceDataBadge = false,
}: {
  target: HackTarget;
  selected: boolean;
  onSelect: (t: HackTarget) => void;
  showPower?: boolean;
  forceDataBadge?: boolean;
}) {
  const qty = dataHeldOnTarget(t);
  return (
    <button
      type="button"
      className={styles.targetRow}
      data-selected={selected}
      disabled={Boolean(t.protected)}
      onClick={() => onSelect(t)}
    >
      <span className={styles.targetRowPrimary}>
        <span className={styles.targetLabel}>
          <SubjectName label={t.label} kind={t.kind} />
        </span>
      </span>
      <span className={styles.targetRowSecondary}>
        <HackEstimateIcons estimate={t.estimates?.steal_data} />
        <span className={styles.targetMeta}>
          {kindUiLabel(t.kind)}
          {showPower && t.power != null
            ? ` · ${formatNationPowerLabel(t.power)}`
            : ""}
        </span>
        {t.protected ? (
          <span className={styles.badge}>Protected</span>
        ) : null}
        {forceDataBadge || qty > 0 ? (
          <span className={`${styles.badge} ${styles.badgeOk}`}>
            {qty} data
          </span>
        ) : t.hasUsableIntel ? (
          <span className={`${styles.badge} ${styles.badgeOk}`}>Data</span>
        ) : null}
      </span>
    </button>
  );
}

/** Compact remaining / planned duration: `1d 3h 32m` (omit zero units). */
function formatDurationMs(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const days = Math.floor(totalSec / 86_400);
  const hours = Math.floor((totalSec % 86_400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0 || days > 0) parts.push(`${hours}h`);
  parts.push(`${minutes}m`);
  return parts.join(" ");
}

function formatRemaining(endsAt: string, nowMs = Date.now()): string {
  const end = new Date(endsAt).getTime();
  if (!Number.isFinite(end)) return "-";
  const left = end - nowMs;
  if (left <= 0) return "0m";
  return formatDurationMs(left);
}

function progressPct(startedAt: string, endsAt: string): number {
  const start = new Date(startedAt).getTime();
  const end = new Date(endsAt).getTime();
  const now = Date.now();
  if (end <= start) return 100;
  return Math.max(0, Math.min(100, Math.round(((now - start) / (end - start)) * 100)));
}

export function H4CKApp({ onClose, initialTarget = null }: Props) {
  const [data, setData] = useState<H4ckStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<WizardStep>(
    initialTarget ? "type" : "target",
  );
  const [hackType, setHackType] = useState<HackType>("steal_data");
  const [target, setTarget] = useState<HackTarget | null>(null);
  const [targetCategory, setTargetCategory] =
    useState<HackTargetCategory>("person");
  const [targetQuery, setTargetQuery] = useState("");
  const [targetResults, setTargetResults] = useState<HackTarget[]>([]);
  const [heldTargets, setHeldTargets] = useState<HackTarget[]>([]);
  const [targetSearchBusy, setTargetSearchBusy] = useState(false);
  const [heldBusy, setHeldBusy] = useState(false);
  const [targetSearchSettled, setTargetSearchSettled] = useState(false);
  const [heldSettled, setHeldSettled] = useState(false);
  const [sectorId, setSectorId] = useState<IndustrySectorId | "">("");
  const [direction, setDirection] = useState<DisinfoDirection>("up");
  /** Data units chosen for Scam / Sabotage (reserved at start). */
  const [packetQty, setPacketQty] = useState(1);
  const [tick, setTick] = useState(0);
  const [celebration, setCelebration] = useState<{
    hackType: HackType;
    label: string;
  } | null>(null);
  const [interceptionHint, setInterceptionHint] = useState<string | null>(null);
  const [page, setPage] = useState<"operations" | "history">("operations");
  const [historyEntries, setHistoryEntries] = useState<H4ckHistoryEntry[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyOffset, setHistoryOffset] = useState(0);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyTypeFilter, setHistoryTypeFilter] = useState<HackType | "all">(
    "all",
  );
  const [historyStatusFilter, setHistoryStatusFilter] = useState<
    "all" | "succeeded" | "failed" | "cancelled_by_police" | "cancelled"
  >("all");
  const [cancelJob, setCancelJob] = useState<HackJobView | null>(null);
  const [historyOriginFilter, setHistoryOriginFilter] = useState<
    "all" | H4ckHistoryOrigin
  >("all");
  const [historyAgentId, setHistoryAgentId] = useState<string>("all");
  const [historyAgents, setHistoryAgents] = useState<AiAgentView[]>([]);
  const historyLimit = H4CK_HISTORY_PAGE_DEFAULT;
  const deepLinkAppliedRef = useRef(false);
  const prevTrackingRef = useRef<number | null>(null);
  const introShownRef = useRef(false);

  const reload = useCallback(async () => {
    const status = await fetchH4ck();
    setData(status);
  }, []);

  const loadHistory = useCallback(
    async (offset = 0) => {
      setHistoryBusy(true);
      try {
        const res = await fetchH4ckHistory({
          limit: historyLimit,
          offset,
          hackType:
            historyTypeFilter === "all" ? undefined : historyTypeFilter,
          status:
            historyStatusFilter === "all" ? undefined : historyStatusFilter,
          origin:
            historyOriginFilter === "all" ? undefined : historyOriginFilter,
          agentId:
            historyOriginFilter === "ai_agents" && historyAgentId !== "all"
              ? historyAgentId
              : undefined,
        });
        setHistoryEntries(res.entries);
        setHistoryTotal(res.total);
        setHistoryOffset(res.offset);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Could not load history",
        );
      } finally {
        setHistoryBusy(false);
      }
    },
    [
      historyLimit,
      historyTypeFilter,
      historyStatusFilter,
      historyOriginFilter,
      historyAgentId,
    ],
  );

  useEffect(() => {
    if (page !== "history") return;
    void loadHistory(0);
  }, [page, loadHistory]);

  useEffect(() => {
    if (page !== "history") return;
    let cancelled = false;
    void fetchAiAgents()
      .then((status) => {
        if (cancelled) return;
        setHistoryAgents(status.installed ? status.agents : []);
      })
      .catch(() => {
        if (!cancelled) setHistoryAgents([]);
      });
    return () => {
      cancelled = true;
    };
  }, [page]);

  const resetTargetPicker = useCallback(() => {
    setTarget(null);
    setTargetQuery("");
    setTargetResults([]);
    setTargetSearchSettled(false);
    setSectorId("");
    setDirection("up");
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    reload()
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load H4CK");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  // Resolve UserFaces deep link after status loads; set target sync so type
  // step never renders with step=type and target=null (race on status load).
  useEffect(() => {
    const slotsFull =
      data != null &&
      data.manualHackSlotsUsed >= data.manualHackSlotCap;
    const gate = gateH4ckDeepLink({
      initialTarget,
      alreadyApplied: deepLinkAppliedRef.current,
      statusReady: data !== null,
      manualSlotsFull: slotsFull,
    });
    if (gate.action !== "apply" || !initialTarget) return;

    deepLinkAppliedRef.current = true;
    setTarget(gate.fallback);
    setTargetCategory(gate.category);
    setHackType(initialTarget.hackType ?? "steal_data");
    setStep("type");

    let cancelled = false;
    void searchH4ckTargets({
      kind: gate.category,
      q: gate.searchQuery,
      limit: 40,
    })
      .then((res) => {
        if (cancelled) return;
        const match = matchDeepLinkTarget(res.results, initialTarget);
        if (match) setTarget(match);
      })
      .catch(() => {
        /* keep sync fallback target */
      });
    return () => {
      cancelled = true;
    };
  }, [initialTarget, data]);

  useEffect(() => {
    const hasJobs = (data?.activeJobs?.length ?? 0) > 0;
    if (!hasJobs) return;
    const tickId = window.setInterval(() => {
      setTick((t) => t + 1);
    }, 1000);
    const reloadId = window.setInterval(() => {
      void reload().catch(() => {
        /* keep UI alive */
      });
    }, 5000);
    return () => {
      window.clearInterval(tickId);
      window.clearInterval(reloadId);
    };
  }, [data?.activeJobs, reload]);

  useEffect(() => {
    if (data == null) return;
    const tracking = data.tracking;
    const prev = prevTrackingRef.current;
    prevTrackingRef.current = tracking;

    if (!introShownRef.current && !hasSeenInterceptionIntro()) {
      introShownRef.current = true;
      markInterceptionIntroSeen();
      setInterceptionHint(INTERCEPTION_FIRST_TIP);
      const timer = window.setTimeout(() => setInterceptionHint(null), 12_000);
      return () => window.clearTimeout(timer);
    }

    if (prev != null && tracking > prev + 0.001) {
      setInterceptionHint(INTERCEPTION_FAIL_HINT);
      const timer = window.setTimeout(() => setInterceptionHint(null), 8_000);
      return () => window.clearTimeout(timer);
    }
  }, [data]);

  // Held-data list for the current kind (does not share cancel with text search).
  useEffect(() => {
    const slotsFull =
      data != null && data.manualHackSlotsUsed >= data.manualHackSlotCap;
    if (step !== "target" || slotsFull) return;

    let cancelled = false;
    setHeldBusy(true);
    void searchH4ckTargets({
      kind: targetCategory,
      usableOnly: true,
      limit: 40,
    })
      .then((res) => {
        if (cancelled) return;
        setHeldTargets(res.results);
        setHeldSettled(true);
      })
      .catch(() => {
        if (cancelled) return;
        setHeldTargets([]);
        setHeldSettled(true);
      })
      .finally(() => {
        if (!cancelled) setHeldBusy(false);
      });

    return () => {
      cancelled = true;
    };
  }, [step, data?.manualHackSlotsUsed, data?.manualHackSlotCap, targetCategory]);

  // Text / nation list (separate cancel flag from held-data fetch).
  useEffect(() => {
    const slotsFull =
      data != null && data.manualHackSlotsUsed >= data.manualHackSlotCap;
    if (step !== "target" || slotsFull) return;

    let cancelled = false;
    const q = normalizeTargetSearchQuery(targetQuery);
    const shouldFetch = shouldFetchTargetSearch({
      category: targetCategory,
      query: targetQuery,
    });

    if (!shouldFetch) {
      setTargetResults([]);
      setTargetSearchSettled(true);
      setTargetSearchBusy(false);
      return () => {
        cancelled = true;
      };
    }

    const debounceMs =
      targetCategory === "person" || targetCategory === "company" ? 180 : 0;
    const handle = window.setTimeout(() => {
      setTargetSearchBusy(true);
      void searchH4ckTargets({
        kind: targetCategory,
        q: q || undefined,
      })
        .then((res) => {
          if (cancelled) return;
          setTargetResults(res.results);
          setTargetSearchSettled(true);
        })
        .catch((err) => {
          if (cancelled) return;
          setError(
            err instanceof Error ? err.message : "Target search failed",
          );
          setTargetResults([]);
          setTargetSearchSettled(true);
        })
        .finally(() => {
          if (!cancelled) setTargetSearchBusy(false);
        });
    }, debounceMs);

    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [
    step,
    data?.manualHackSlotsUsed,
    data?.manualHackSlotCap,
    targetCategory,
    targetQuery,
  ]);

  function selectTarget(t: HackTarget) {
    setTarget(t);
    setHackType("steal_data");
    setSectorId("");
    setDirection("up");
    setPacketQty(1);
    setStep("type");
  }

  const heldOnTarget = target ? dataHeldOnTarget(target) : 0;
  const scamQtyMax = Math.min(heldOnTarget, SCAM_PACKETS_FOR_CAP);
  const sabotageQtyMax = Math.min(heldOnTarget, SABOTAGE_PACKETS_CONSUMED);
  const dataQtyMax =
    hackType === "scam"
      ? scamQtyMax
      : hackType === "sabotage"
        ? sabotageQtyMax
        : 0;
  const dataQtyMin = dataQtyMax >= 1 ? 1 : 0;
  const clampedPacketQty = Math.max(
    dataQtyMin,
    Math.min(packetQty, dataQtyMax || 1),
  );
  const liveScamPct =
    hackType === "scam" && clampedPacketQty >= 1
      ? scamPctFromPackets(clampedPacketQty)
      : 0;

  async function onStart() {
    if (!target || busy) return;
    if (hackType === "disinfo" && (!sectorId || !direction)) return;
    if (data) {
      const gate = typeAvailability(hackType, target, data);
      if (!gate.available) {
        setError(gate.reason ?? "Hack type unavailable");
        return;
      }
    }
    if (hackType === "scam") {
      if (scamQtyMax < 1 || clampedPacketQty < 1 || clampedPacketQty > scamQtyMax) {
        setError(
          scamQtyMax < 1
            ? "Scam needs at least 1 data on that target"
            : `Choose between 1 and ${scamQtyMax} data for this Scam`,
        );
        return;
      }
    }
    if (hackType === "sabotage") {
      if (sabotageQtyMax < SABOTAGE_PACKETS_CONSUMED) {
        setError(
          `Sabotage needs ${SABOTAGE_PACKETS_CONSUMED} data on that company`,
        );
        return;
      }
    }
    setBusy(true);
    setError(null);
    try {
      await startHack({
        hackType,
        targetId: target.id,
        targetKind: target.kind as TargetKind,
        ...(hackType === "disinfo"
          ? { sectorId, direction }
          : {}),
        ...(hackType === "scam" ? { packetQty: clampedPacketQty } : {}),
        ...(hackType === "sabotage"
          ? { packetQty: SABOTAGE_PACKETS_CONSUMED }
          : {}),
      });
      setStep("target");
      resetTargetPicker();
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start hack");
    } finally {
      setBusy(false);
    }
  }

  async function onForceComplete(
    outcome: "succeeded" | "failed",
    jobId?: string,
  ) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const prev =
        (jobId
          ? data?.activeJobs?.find((j) => j.id === jobId)
          : data?.activeJobs?.[0]) ?? data?.activeJob;
      await forceCompleteHack(outcome, jobId);
      if (
        outcome === "succeeded" &&
        prev?.hackType === "disinfo"
      ) {
        setCelebration({
          hackType: "disinfo",
          label: prev.targetLabel,
        });
        window.setTimeout(() => setCelebration(null), 4200);
      }
      await reload();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : outcome === "failed"
            ? "Force fail failed"
            : "Force complete failed",
      );
    } finally {
      setBusy(false);
    }
  }

  async function onBuyParallelThreads() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await buyParallelThreads();
      await reload();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not buy Parallel Threads",
      );
    } finally {
      setBusy(false);
    }
  }

  async function onConfirmCancelHack() {
    if (!cancelJob || busy) return;
    setBusy(true);
    setError(null);
    try {
      await cancelHack(cancelJob.id);
      setCancelJob(null);
      await reload();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not cancel hack",
      );
      setCancelJob(null);
      try {
        await reload();
      } catch {
        /* ignore */
      }
    } finally {
      setBusy(false);
    }
  }

  const phase = resolveLoadPhase({
    loading,
    error,
    settled: data !== null,
    isEmpty: false,
  });

  const memPct = data
    ? Math.min(
        100,
        Math.round((data.memory.used / Math.max(1, data.memory.cap)) * 100),
      )
    : 0;

  const activeJobs = data?.activeJobs ?? [];
  const manualSlotsFull =
    data != null && data.manualHackSlotsUsed >= data.manualHackSlotCap;
  const canAffordParallel =
    data?.nextParallelThreadsCost != null &&
    data.money >= data.nextParallelThreadsCost;
  // keep tick referenced so progress bars re-render each second
  void tick;

  const trackingPct = data ? Math.round(data.tracking * 100) : 0;
  const policeLockedNow = Boolean(
    data?.policeLockUntil &&
      new Date(data.policeLockUntil).getTime() > Date.now(),
  );
  const interceptionSoftHint =
    interceptionHint ??
    (trackingPct >= INTERCEPTION_HIGH_PCT && !policeLockedNow
      ? INTERCEPTION_HIGH_HINT
      : null);

  void tick;

  return (
    <div className={styles.shell} data-app="h4ck" role="dialog" aria-modal="true">
      <header className={styles.header}>
        <button
          type="button"
          className={styles.back}
          onClick={onClose}
          aria-label="Back"
          title="Back"
        >
          ←
        </button>
        <div className={styles.brand}>
          <p className={styles.brandName}>H4CK</p>
          <p className={styles.brandSub}>
            Steal data from targets, or scam them for money.
          </p>
        </div>
        <div className={styles.meters}>
          <span>
            Disk {data ? `${data.memory.used}/${data.memory.cap}` : "-"} (
            {memPct}%)
          </span>
          <div
            className={styles.heatMeter}
            aria-label={INTERCEPTION_LABEL}
            title={INTERCEPTION_TOOLTIP}
          >
            <span>
              {INTERCEPTION_LABEL}{" "}
              {data ? `${trackingPct}%` : "-"}
            </span>
            <span className={styles.heatTrack} aria-hidden="true">
              <span
                className={styles.heatFill}
                style={{
                  width: `${data ? trackingPct : 0}%`,
                }}
              />
            </span>
            {interceptionSoftHint ? (
              <p className={styles.heatHint} role="status">
                {interceptionSoftHint}
              </p>
            ) : null}
          </div>
        </div>
      </header>

      {data?.policeLockUntil &&
      new Date(data.policeLockUntil).getTime() > Date.now() ? (
        <p className={styles.lockBanner} role="status">
          Police lock until{" "}
          {new Date(data.policeLockUntil).toLocaleString(undefined, {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })}
          . Tools are offline. Chat still works.
        </p>
      ) : null}

      <main className={styles.main}>
        {error ? <p className={styles.error}>{error}</p> : null}

        <div className={styles.pageTabs} role="tablist" aria-label="H4CK pages">
          <button
            type="button"
            role="tab"
            className={styles.pageTab}
            aria-selected={page === "operations"}
            data-active={page === "operations"}
            onClick={() => setPage("operations")}
          >
            Operations
          </button>
          <button
            type="button"
            role="tab"
            className={styles.pageTab}
            aria-selected={page === "history"}
            data-active={page === "history"}
            onClick={() => setPage("history")}
          >
            History
          </button>
        </div>

        {phase === "loading" || phase === "idle" ? (
          <LoadingBlock label="Loading H4CK…" />
        ) : null}

        {page === "history" ? (
          <section className={styles.panel} aria-label="Hack history">
            <h2 className={styles.panelTitle}>History</h2>
            <p className={styles.note}>
              Your settled hacks, newest first. Manual and AI Agents included.
            </p>
            <div className={styles.historyFilters}>
              <label className={styles.fieldLabel} htmlFor="h4ck-history-type">
                Type
              </label>
              <select
                id="h4ck-history-type"
                className={styles.kindSelect}
                value={historyTypeFilter}
                onChange={(e) => {
                  const v = e.target.value;
                  setHistoryTypeFilter(v === "all" ? "all" : (v as HackType));
                }}
              >
                <option value="all">All types</option>
                <option value="steal_data">Steal data</option>
                <option value="scam">Scam</option>
                <option value="spy">Spy</option>
                <option value="disinfo">Disinfo</option>
                <option value="hidden_port">Hidden Port</option>
                <option value="sabotage">Sabotage</option>
                <option value="block_services">Block Services</option>
                <option value="electoral_interference">
                  Electoral Interference
                </option>
                <option value="counter_hack">Counter-hack</option>
              </select>
              <label
                className={styles.fieldLabel}
                htmlFor="h4ck-history-status"
              >
                Outcome
              </label>
              <select
                id="h4ck-history-status"
                className={styles.kindSelect}
                value={historyStatusFilter}
                onChange={(e) => {
                  const v = e.target.value;
                  setHistoryStatusFilter(
                    v === "all"
                      ? "all"
                      : (v as
                          | "succeeded"
                          | "failed"
                          | "cancelled_by_police"
                          | "cancelled"),
                  );
                }}
              >
                <option value="all">All outcomes</option>
                <option value="succeeded">Succeeded</option>
                <option value="failed">Failed</option>
                <option value="cancelled_by_police">
                  Cancelled by police
                </option>
                <option value="cancelled">Cancelled</option>
              </select>
              <label
                className={styles.fieldLabel}
                htmlFor="h4ck-history-origin"
              >
                Origin
              </label>
              <select
                id="h4ck-history-origin"
                className={styles.kindSelect}
                value={historyOriginFilter}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === "manual" || v === "ai_agents") {
                    setHistoryOriginFilter(v);
                  } else {
                    setHistoryOriginFilter("all");
                  }
                  setHistoryAgentId("all");
                }}
              >
                <option value="all">All origins</option>
                <option value="manual">Manual</option>
                <option value="ai_agents">AI Agents</option>
              </select>
              {historyOriginFilter === "ai_agents" &&
              historyAgents.length > 0 ? (
                <>
                  <label
                    className={styles.fieldLabel}
                    htmlFor="h4ck-history-agent"
                  >
                    Agent
                  </label>
                  <select
                    id="h4ck-history-agent"
                    className={styles.kindSelect}
                    value={historyAgentId}
                    onChange={(e) => {
                      setHistoryAgentId(e.target.value);
                    }}
                  >
                    <option value="all">All AI Agents</option>
                    {historyAgents.map((agent) => (
                      <option key={agent.id} value={agent.id}>
                        {`Agent ${agent.slotIndex}`}
                      </option>
                    ))}
                  </select>
                </>
              ) : null}
            </div>
            {historyBusy && historyEntries.length === 0 ? (
              <LoadingBlock label="Loading history…" />
            ) : null}
            {!historyBusy && historyEntries.length === 0 ? (
              <p className={styles.empty}>No settled hacks yet.</p>
            ) : null}
            <div className={styles.historyList}>
              {historyEntries.map((entry) => (
                <article key={entry.id} className={styles.historyCard}>
                  <div className={styles.historyHead}>
                    <span className={styles.historyType}>
                      {hackTypeLabel(entry.hackType)}
                    </span>
                    <span
                      className={styles.historyOutcome}
                      data-status={entry.status}
                    >
                      {outcomeLabel(entry.status)}
                    </span>
                  </div>
                  <p className={styles.historyTarget}>
                    <SubjectName
                      label={entry.targetLabel}
                      kind={entry.targetKind}
                    />
                    <span className={styles.historyMeta}>
                      {" "}
                      · {entry.targetKind}
                      {entry.fromAiAgent ? " · AI Agents" : " · Manual"}
                    </span>
                  </p>
                  <p className={styles.historyDetail}>
                    {formatHistoryResult(entry)}
                    {entry.moneyCost > 0
                      ? ` · cost ${formatMoney(entry.moneyCost)}`
                      : ""}
                    {` · success ${Math.round(entry.successChance * 100)}%`}
                  </p>
                  <p className={styles.historyDetail}>
                    {formatHistoryWhen(entry.completedAt)}
                    {` · ran ${formatHistoryDuration(entry.actualDurationMs)}`}
                    {entry.disinfoSectorId
                      ? ` · product ${entry.disinfoSectorId} ${entry.disinfoDirection ?? ""}`
                      : ""}
                  </p>
                </article>
              ))}
            </div>
            <div className={styles.historyPager}>
              <button
                type="button"
                className={styles.secondary}
                disabled={historyBusy || historyOffset <= 0}
                onClick={() =>
                  void loadHistory(Math.max(0, historyOffset - historyLimit))
                }
              >
                Newer
              </button>
              <span className={styles.note}>
                {historyTotal === 0
                  ? "0"
                  : `${historyOffset + 1} to ${Math.min(historyOffset + historyEntries.length, historyTotal)} of ${historyTotal}`}
              </span>
              <button
                type="button"
                className={styles.secondary}
                disabled={
                  historyBusy ||
                  historyOffset + historyEntries.length >= historyTotal
                }
                onClick={() => void loadHistory(historyOffset + historyLimit)}
              >
                Older
              </button>
            </div>
          </section>
        ) : null}

        {page === "operations" && celebration ? (
          <section className={styles.panel} aria-live="polite">
            <h2 className={styles.panelTitle}>Disinfo landed</h2>
            <HackJobViz hackType="disinfo" />
            <p className={styles.note}>
              Public preference push on {celebration.label}. Check GlobalNews23
              Products.
            </p>
          </section>
        ) : null}

        {page === "operations" ? (
          <>
        {data ? (
          <section
            className={`${styles.panel} ${styles.parallelPanel}`}
            aria-label="Parallel Threads"
          >
            <div className={styles.parallelRow}>
              <div className={styles.parallelCopy}>
                <h2 className={styles.parallelTitle}>Parallel Threads</h2>
                <p className={styles.parallelMeta}>
                  {data.manualHackSlotsUsed}/{data.manualHackSlotCap} slots
                  {data.parallelThreadsLevel > 0
                    ? ` · ${data.parallelThreadsLevel} upgrades`
                    : ""}
                </p>
              </div>
              {data.nextParallelThreadsCost != null ? (
                <button
                  type="button"
                  className={styles.parallelBuy}
                  disabled={busy || !canAffordParallel}
                  aria-busy={busy}
                  onClick={() => void onBuyParallelThreads()}
                >
                  <BusyLabel
                    busy={busy}
                    idle={formatMoney(data.nextParallelThreadsCost)}
                    pending="…"
                  />
                </button>
              ) : (
                <p className={styles.parallelCap}>Maxed</p>
              )}
            </div>
          </section>
        ) : null}

        {activeJobs.length > 0 ? (
          <section className={styles.panel} aria-live="polite">
            <h2 className={styles.panelTitle}>
              Active job{activeJobs.length > 1 ? "s" : ""}
            </h2>
            <div className={styles.activeJobs}>
              {activeJobs.map((job) => {
                const pct = progressPct(job.startedAt, job.endsAt);
                return (
                  <article key={job.id} className={styles.activeJobCard}>
                    <HackJobViz hackType={job.hackType} />
                    <div className={styles.barTrack} aria-hidden="true">
                      <div
                        className={styles.barFill}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p className={styles.progress}>
                      {`> ${hackTypeLabel(job.hackType)}`}
                      {"\n> target "}
                      <SubjectName
                        label={job.targetLabel}
                        kind={job.targetKind}
                      />
                      {job.hackType === "disinfo"
                        ? `\n> product ${job.disinfoSectorId ?? "-"} · ${job.disinfoDirection ?? "-"}`
                        : ""}
                      {`\n> success ~${Math.round(job.successChance * 100)}%`}
                      {`\n> remaining ${formatRemaining(job.endsAt)}`}
                      {`\n> progress ${pct}%`}
                    </p>
                    <div className={styles.activeJobActions}>
                      <button
                        type="button"
                        className={styles.cancelBtn}
                        disabled={busy}
                        aria-busy={busy && cancelJob?.id === job.id}
                        onClick={() => setCancelJob(job)}
                      >
                        Cancel
                      </button>
                    </div>
                    {data?.devCheats ? (
                      <div
                        className={styles.devRow}
                        aria-label="Developer cheats"
                      >
                        <div className={styles.devActions}>
                          <button
                            type="button"
                            className={styles.secondary}
                            disabled={busy}
                            aria-busy={busy}
                            onClick={() =>
                              void onForceComplete("succeeded", job.id)
                            }
                          >
                            <BusyLabel
                              busy={busy}
                              idle="Force succeed"
                              pending="Completing…"
                            />
                          </button>
                          <button
                            type="button"
                            className={styles.devFail}
                            disabled={busy}
                            aria-busy={busy}
                            onClick={() =>
                              void onForceComplete("failed", job.id)
                            }
                          >
                            <BusyLabel
                              busy={busy}
                              idle="Force fail"
                              pending="Failing…"
                            />
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          </section>
        ) : null}

        {data && !manualSlotsFull ? (
          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>New operation</h2>
            <div className={styles.wizardSteps}>
              <button
                type="button"
                className={styles.step}
                data-active={step === "target"}
                onClick={() => setStep("target")}
              >
                1 · Target
              </button>
              <button
                type="button"
                className={styles.step}
                data-active={step === "type"}
                disabled={!target}
                onClick={() => target && setStep("type")}
              >
                2 · Type
              </button>
              {hackType === "disinfo" ? (
                <button
                  type="button"
                  className={styles.step}
                  data-active={step === "product"}
                  disabled={!target}
                  onClick={() => setStep("product")}
                >
                  3 · Product
                </button>
              ) : null}
              <button
                type="button"
                className={styles.step}
                data-active={step === "confirm"}
                disabled={
                  !target ||
                  (hackType === "disinfo" && (!sectorId || !direction))
                }
                onClick={() => setStep("confirm")}
              >
                {hackType === "disinfo" ? "4 · Confirm" : "3 · Confirm"}
              </button>
            </div>

            {step === "target" ? (
              <div className={styles.targetPicker}>
                <label className={styles.fieldLabel} htmlFor="h4ck-target-kind">
                  Target kind
                </label>
                <select
                  id="h4ck-target-kind"
                  className={styles.kindSelect}
                  value={targetCategory}
                  onChange={(e) => {
                    const next = e.target.value as HackTargetCategory;
                    setTargetCategory(next);
                    setTarget(null);
                    setTargetQuery("");
                    setTargetResults([]);
                    setTargetSearchSettled(false);
                    setHeldSettled(false);
                  }}
                >
                  {TARGET_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>

                {targetCategory === "person" ? (
                  <>
                    <label
                      className={styles.fieldLabel}
                      htmlFor="h4ck-target-search"
                    >
                      Search person
                    </label>
                    <input
                      id="h4ck-target-search"
                      className={styles.searchInput}
                      type="search"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="Type a nick or NPC name…"
                      value={targetQuery}
                      onChange={(e) => {
                        setTargetQuery(e.target.value);
                        setTargetSearchSettled(false);
                      }}
                    />
                  </>
                ) : null}

                {targetCategory === "company" ? (
                  <>
                    <label
                      className={styles.fieldLabel}
                      htmlFor="h4ck-target-search"
                    >
                      Search company
                    </label>
                    <input
                      id="h4ck-target-search"
                      className={styles.searchInput}
                      type="search"
                      autoComplete="off"
                      spellCheck={false}
                      placeholder="Type a company name…"
                      value={targetQuery}
                      onChange={(e) => {
                        setTargetQuery(e.target.value);
                        setTargetSearchSettled(false);
                      }}
                    />
                  </>
                ) : null}

                {targetCategory === "nation" ? (
                  <p className={styles.searchHint}>
                    Nations ranked by Nation power (strongest first).
                  </p>
                ) : null}

                {targetCategory !== "person" ||
                normalizeTargetSearchQuery(targetQuery).length > 0 ? (
                  <div className={styles.targetList} aria-live="polite">
                    {targetSearchBusy && !targetSearchSettled ? (
                      <Skeleton lines={3} tone="row" />
                    ) : null}
                    {targetSearchSettled && targetResults.length === 0 ? (
                      <p className={styles.empty}>
                        {targetCategory === "nation"
                          ? "No nations available."
                          : normalizeTargetSearchQuery(targetQuery).length < 1
                            ? "Type to search targets."
                            : "No matching targets."}
                      </p>
                    ) : null}
                    {targetResults.map((t) => (
                      <TargetRowButton
                        key={`${t.kind}:${t.id}`}
                        target={t}
                        selected={
                          target?.id === t.id && target?.kind === t.kind
                        }
                        onSelect={selectTarget}
                        showPower
                      />
                    ))}
                  </div>
                ) : null}

                <p className={styles.fieldLabel}>Your data</p>
                <p className={styles.searchHint}>
                  Targets you already hold data on, sorted by data quantity.
                  Useful for Scam and other types that need data.
                </p>
                <div className={styles.targetList} aria-live="polite">
                  {heldBusy && !heldSettled ? (
                    <Skeleton lines={3} tone="row" />
                  ) : null}
                  {heldSettled && heldTargets.length === 0 ? (
                    <p className={styles.empty}>
                      No data held for this kind yet. Steal data first.
                    </p>
                  ) : null}
                  {heldTargets.map((t) => (
                    <TargetRowButton
                      key={`held:${t.kind}:${t.id}`}
                      target={t}
                      selected={
                        target?.id === t.id && target?.kind === t.kind
                      }
                      onSelect={selectTarget}
                      forceDataBadge
                    />
                  ))}
                </div>
              </div>
            ) : null}

            {step === "type" && target ? (
              <div className={styles.typeGrid}>
                <p className={styles.confirmLine}>
                  Target:{" "}
                  <SubjectName label={target.label} kind={target.kind} /> (
                  {kindUiLabel(target.kind)})
                  {dataHeldOnTarget(target) > 0
                    ? ` · ${dataHeldOnTarget(target)} data held`
                    : ""}
                </p>
                {(
                  [
                    {
                      id: "steal_data" as const,
                      name: "Steal data",
                      hint: "Copy data onto your Disk. The target keeps theirs.",
                      details:
                        "Blocked if Disk is full. Sell data in BigBlackMarket to free space.",
                    },
                    {
                      id: "scam" as const,
                      name: "Scam",
                      hint: "Take money using data you hold on this target.",
                      details: `Needs data on the target. Takes ${formatScamTakePercent(SCAM_PCT_MIN)} to ${formatScamTakePercent(SCAM_PCT_CAP)} of their available money (more data helps, up to ${SCAM_PACKETS_FOR_CAP}). Uses up that data on success. About ${SCAM_DURATION_MIN_MINUTES} to ${SCAM_DURATION_MAX_MINUTES} minutes.`,
                    },
                    {
                      id: "spy" as const,
                      name: "Spy",
                      hint: "Unlock hidden money, server, agents, and data on their profile.",
                      details: `Free. Same duration as Steal. A bit easier than Steal (plus ${Math.round(SPY_SUCCESS_BONUS * 100)}%, max ${Math.round(SPY_SUCCESS_CHANCE_CAP * 100)}%). No data needed or spent.`,
                    },
                    {
                      id: "disinfo" as const,
                      name: "Disinfo",
                      hint: "Push a nation's public preference on one product.",
                      details:
                        "Pick a nation, one product, and up or down. More data on that nation means a bigger shift.",
                    },
                    {
                      id: "hidden_port" as const,
                      name: "Hidden Port",
                      hint: "Plant a backdoor that helps your later hacks here.",
                      details: `Costs ${HIDDEN_PORT_COST.toLocaleString("en-US")} when you start. Same duration and chance as Steal. On success, your later hacks (and your AI Agents) on this target are ${HIDDEN_PORT_SUCCESS_DELTA_PP}% more likely to succeed (max ${Math.round(HIDDEN_PORT_SUCCESS_CHANCE_CAP * 100)}%) and finish in ${HIDDEN_PORT_DURATION_MULT === 0.5 ? "half" : `${HIDDEN_PORT_DURATION_MULT}×`} the time for 24 hours. Target players are told only if the plant fails.`,
                    },
                    {
                      id: "sabotage" as const,
                      name: "Sabotage",
                      hint: "Cut a company's daily income for a day.",
                      details: `Companies only. Costs ${SABOTAGE_COST.toLocaleString("en-US")} when you start and uses ${SABOTAGE_PACKETS_CONSUMED} company data on success. Same duration and chance as Steal. Each success cuts daily income by another ${SABOTAGE_INCOME_REDUCTION_PCT}% for 24 hours (stacks).`,
                    },
                    {
                      id: "block_services" as const,
                      name: "Block Services",
                      hint: "Cut company seat income in a nation for a day.",
                      details: `Nations only. Costs ${BLOCK_SERVICES_COST.toLocaleString("en-US")} when you start. Same duration and chance as Steal. Each success cuts seat income in that nation by another ${BLOCK_SERVICES_INCOME_REDUCTION_PCT}% for 24 hours (stacks). Manual only. Founders with a seat there are notified.`,
                    },
                    {
                      id: "electoral_interference" as const,
                      name: "Electoral Interference",
                      hint: "Make your next Disinfo on this nation hit harder.",
                      details: `Nations only. Costs ${ELECTORAL_INTERFERENCE_COST.toLocaleString("en-US")} when you start. Same duration and chance as Disinfo. On success, your later Disinfo (and your AI Agents) on this nation hit ${ELECTORAL_DISINFO_SHIFT_MULT === 2 ? "twice" : `${ELECTORAL_DISINFO_SHIFT_MULT}×`} as hard for 24 hours. Manual only. Starting again replaces the old boost.`,
                    },
                    {
                      id: "counter_hack" as const,
                      name: "Counter-hack",
                      hint: "Shield yourself, your company, or another player.",
                      details: `Free. Takes ${Math.round(COUNTER_HACK_JOB_MS / 60_000)} min with a ${Math.round(COUNTER_HACK_SUCCESS_CHANCE * 100)}% chance. Failed jobs do not fill the police bar. A successful shield lowers attackers' chance by ${Math.abs(COUNTER_HACK_SUCCESS_DELTA_PP)}% (floor ${Math.round(COUNTER_HACK_SUCCESS_FLOOR * 100)}%) and makes their jobs longer (+${COUNTER_HACK_DURATION_ADD}) for 24 hours. Only one shield can be active on a target at a time. A new success does not add a second shield and does not extend the current one. One shield per person per target every 12 hours.`,
                    },
                  ] as const
                ).map((opt) => {
                  const gate = typeAvailability(opt.id, target, data);
                  return (
                    <div key={opt.id} className={styles.typeOption}>
                      <button
                        type="button"
                        className={styles.typeBtn}
                        data-selected={hackType === opt.id}
                        disabled={!gate.available}
                        title={gate.reason ?? undefined}
                        onClick={() => {
                          if (!gate.available) return;
                          setHackType(opt.id);
                          const held = dataHeldOnTarget(target);
                          if (opt.id === "scam") {
                            setPacketQty(
                              Math.max(1, Math.min(held, SCAM_PACKETS_FOR_CAP)),
                            );
                          } else if (opt.id === "sabotage") {
                            setPacketQty(SABOTAGE_PACKETS_CONSUMED);
                          }
                          if (opt.id === "disinfo") {
                            setStep("product");
                          } else {
                            setStep("confirm");
                          }
                        }}
                      >
                        <span className={styles.typeName}>{opt.name}</span>
                        <span className={styles.typeHint}>
                          {gate.available
                            ? opt.hint
                            : (gate.reason ?? "Unavailable for this target.")}
                        </span>
                      </button>
                      {gate.available ? (
                        <details className={styles.typeDetails}>
                          <summary>Details</summary>
                          <p>{opt.details}</p>
                        </details>
                      ) : null}
                    </div>
                  );
                })}
                <button
                  type="button"
                  className={styles.secondary}
                  onClick={() => {
                    resetTargetPicker();
                    setStep("target");
                  }}
                >
                  Change target
                </button>
              </div>
            ) : null}

            {step === "product" && target && hackType === "disinfo" ? (
              <div className={styles.confirmBox}>
                <p className={styles.confirmLine}>
                  Product for{" "}
                  <SubjectName label={target.label} kind={target.kind} />
                </p>
                <label className={styles.fieldLabel} htmlFor="h4ck-sector">
                  Industry product
                </label>
                <select
                  id="h4ck-sector"
                  className={styles.kindSelect}
                  value={sectorId}
                  onChange={(e) =>
                    setSectorId(e.target.value as IndustrySectorId | "")
                  }
                >
                  <option value="">Select product…</option>
                  {INDUSTRY_SECTOR_LIST.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.side})
                    </option>
                  ))}
                </select>
                <label className={styles.fieldLabel} htmlFor="h4ck-dir">
                  Direction
                </label>
                <select
                  id="h4ck-dir"
                  className={styles.kindSelect}
                  value={direction}
                  onChange={(e) =>
                    setDirection(e.target.value as DisinfoDirection)
                  }
                >
                  <option value="up">Push up</option>
                  <option value="down">Push down</option>
                </select>
                <button
                  type="button"
                  className={styles.primary}
                  disabled={!sectorId}
                  onClick={() => setStep("confirm")}
                >
                  Continue
                </button>
              </div>
            ) : null}

            {step === "confirm" && target ? (
              <div className={styles.confirmBox}>
                <p className={styles.confirmLine}>
                  Run{" "}
                  <strong className={styles.mono}>
                    {hackTypeLabel(hackType)}
                  </strong>{" "}
                  on <SubjectName label={target.label} kind={target.kind} /> (
                  {kindUiLabel(target.kind)}
                  )
                  {hackType === "disinfo"
                    ? ` · ${INDUSTRY_SECTOR_LIST.find((s) => s.id === sectorId)?.name ?? sectorId} · ${direction}`
                    : ""}
                  .
                </p>
                {target.counterHackUntil && hackType !== "counter_hack" ? (
                  <p className={styles.note}>
                    Protected by counter-hack until{" "}
                    {new Date(target.counterHackUntil).toLocaleString(
                      undefined,
                      {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      },
                    )}
                    .
                  </p>
                ) : null}
                {target.counterHackUntil && hackType === "counter_hack" ? (
                  <p className={styles.note}>
                    A Counter-hack shield is already active until{" "}
                    {new Date(target.counterHackUntil).toLocaleString(
                      undefined,
                      {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      },
                    )}
                    . A new success will not add a second shield and will not
                    extend the current one.
                  </p>
                ) : null}
                <p className={styles.note}>
                  {(() => {
                    const est =
                      hackType === "disinfo"
                        ? target.estimates?.disinfo
                        : hackType === "scam"
                          ? target.estimates?.scam
                          : hackType === "spy"
                            ? target.estimates?.spy
                            : hackType === "hidden_port"
                              ? target.estimates?.hidden_port
                              : hackType === "sabotage"
                                ? target.estimates?.sabotage
                                : hackType === "block_services"
                                  ? target.estimates?.block_services
                                  : hackType === "electoral_interference"
                                    ? target.estimates?.electoral_interference
                                    : hackType === "counter_hack"
                                      ? target.estimates?.counter_hack
                                      : target.estimates?.steal_data;
                    if (est) {
                      let line = `Success ~${Math.round(est.successChance * 100)}% · ETA ${formatDurationMs(est.durationMs)}. `;
                      if (hackType === "hidden_port") {
                        line += `Costs ${HIDDEN_PORT_COST.toLocaleString("en-US")} when you start. `;
                      }
                      if (hackType === "sabotage") {
                        line += `Costs ${SABOTAGE_COST.toLocaleString("en-US")} when you start; reserves ${SABOTAGE_PACKETS_CONSUMED} data until the job ends. `;
                      }
                      if (hackType === "block_services") {
                        line += `Costs ${BLOCK_SERVICES_COST.toLocaleString("en-US")} when you start. `;
                      }
                      if (hackType === "electoral_interference") {
                        line += `Costs ${ELECTORAL_INTERFERENCE_COST.toLocaleString("en-US")} when you start. `;
                      }
                      if (hackType === "counter_hack") {
                        line += "Free. ";
                      }
                      return line;
                    }
                    return `About ${formatHours(data.approxEasyHackHours)}. `;
                  })()}
                  Keeps running if you close the app.
                  {data.gamberoMissionTargetLabel ? (
                    <>
                      {" "}
                      Gambero tutorial: Steal data on{" "}
                      <EntityName>{data.gamberoMissionTargetLabel}</EntityName>.
                    </>
                  ) : (
                    " Pick any target. Gambero tips arrive in UserFaces chat."
                  )}
                </p>
                {hackType === "scam" || hackType === "sabotage" ? (
                  <div className={styles.dataQtyBox}>
                    <label className={styles.dataQtyLabel} htmlFor="h4ck-data-qty">
                      Data to use:{" "}
                      <strong className={styles.mono}>
                        {hackType === "sabotage"
                          ? SABOTAGE_PACKETS_CONSUMED
                          : clampedPacketQty}
                      </strong>
                      {dataQtyMax > 0 ? ` / ${dataQtyMax}` : ""}
                    </label>
                    <input
                      id="h4ck-data-qty"
                      className={styles.dataQtySlider}
                      type="range"
                      min={
                        hackType === "sabotage"
                          ? SABOTAGE_PACKETS_CONSUMED
                          : Math.max(1, dataQtyMin)
                      }
                      max={
                        hackType === "sabotage"
                          ? Math.max(SABOTAGE_PACKETS_CONSUMED, dataQtyMax)
                          : Math.max(1, dataQtyMax)
                      }
                      step={1}
                      value={
                        hackType === "sabotage"
                          ? SABOTAGE_PACKETS_CONSUMED
                          : clampedPacketQty
                      }
                      disabled={
                        busy ||
                        (hackType === "scam" && scamQtyMax < 1) ||
                        (hackType === "sabotage" &&
                          sabotageQtyMax < SABOTAGE_PACKETS_CONSUMED)
                      }
                      onChange={(e) => {
                        const next = Number(e.target.value);
                        if (!Number.isFinite(next)) return;
                        setPacketQty(Math.floor(next));
                      }}
                    />
                    {hackType === "scam" ? (
                      <p className={styles.dataQtyHint}>
                        On success take about{" "}
                        <strong className={styles.mono}>
                          {formatScamTakePercent(liveScamPct)}
                        </strong>{" "}
                        of the target money
                        {(() => {
                          const est = target.estimates?.scam;
                          if (
                            est?.scamPct == null ||
                            est.scamPct <= 0 ||
                            est.estimatedPayout == null
                          ) {
                            return "";
                          }
                          const approx = Math.floor(
                            (est.estimatedPayout / est.scamPct) * liveScamPct,
                          );
                          return ` (about ${approx} money)`;
                        })()}
                        . Data is reserved until the job ends. Cap{" "}
                        {formatScamTakePercent(SCAM_PCT_CAP)} at {SCAM_PACKETS_FOR_CAP}{" "}
                        data ({formatScamTakePercent(SCAM_PCT_MIN)} at 1).
                      </p>
                    ) : (
                      <p className={styles.dataQtyHint}>
                        Sabotage always reserves {SABOTAGE_PACKETS_CONSUMED} data
                        on this company until success or failure.
                      </p>
                    )}
                  </div>
                ) : null}
                <details className={styles.confirmDetails}>
                  <summary>Details</summary>
                  <p className={styles.note}>
                    {hackType === "disinfo"
                      ? "Uses data you hold on this nation (does not spend it). The shift is public."
                      : hackType === "spy"
                        ? "Unlocks a snapshot of hidden profile stats. Target players get a notice."
                        : hackType === "hidden_port"
                          ? "Plants a 24-hour backdoor for your later hacks and AI Agents on this target. Players are told only if the plant fails."
                          : hackType === "sabotage"
                            ? "Cuts company daily income by another 5% for 24 hours (stacks). Founders are notified."
                            : hackType === "block_services"
                              ? "Cuts seat income in that nation by another 10% for 24 hours (stacks). Founders with a seat there are notified."
                              : hackType === "electoral_interference"
                                ? "Your Disinfo on this nation hits twice as hard for 24 hours (you and your AI Agents)."
                                : hackType === "counter_hack"
                                  ? "Free 15-minute job at 80% chance. One active shield lowers attacker success and makes their jobs longer. A second success does not add another shield. Failed shields do not fill the police bar."
                                  : "Uses one Parallel Threads slot. You get a notification when it ends."}
                  </p>
                </details>
                <button
                  type="button"
                  className={styles.primary}
                  disabled={
                    busy ||
                    (hackType === "disinfo" && (!sectorId || !direction))
                  }
                  aria-busy={busy}
                  onClick={() => void onStart()}
                >
                  <BusyLabel
                    busy={busy}
                    idle="Confirm & start"
                    pending="Starting…"
                  />
                </button>
              </div>
            ) : null}

            {data.memory.full ? (
              <p className={styles.note}>
                Disk full. You cannot Steal, Backup, buy data, or start Steal AI
                Agents until you free space. Sell data in BigBlackMarket.
              </p>
            ) : null}
          </section>
        ) : null}

        <p className={styles.note}>Sell data in BigBlackMarket for money.</p>
        <details className={styles.footerDetails}>
          <summary>Details</summary>
          <p className={styles.note}>
            Play day {data?.playDays ?? "-"} of{" "}
            {data?.constants.newbieProtectionDays ?? 14}. Early shield: under{" "}
            {data?.constants.newbieDataThreshold ?? 50} data until then, or until
            CPU level {data?.constants.newbiePowerLevelExit ?? 2}. Once lost,
            gone for good. Disinfo needs nation data and shows on the public
            map.
          </p>
        </details>
          </>
        ) : null}


      </main>

      {cancelJob ? (
        <CancelHackConfirmModal
          job={cancelJob}
          busy={busy}
          onKeep={() => {
            if (!busy) setCancelJob(null);
          }}
          onConfirm={() => {
            void onConfirmCancelHack();
          }}
        />
      ) : null}
    </div>
  );
}

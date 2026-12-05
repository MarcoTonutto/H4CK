import { useCallback, useEffect, useRef, useState } from "react";
import type {
  DisinfoDirection,
  H4ckStatusResponse,
  HackTarget,
  HackTargetCategory,
  HackType,
  IndustrySectorId,
  TargetKind,
} from "@h4ck/shared";
import {
  GAMBERO_MISSION_TARGET_LABEL,
  BLOCK_SERVICES_COST,
  BLOCK_SERVICES_INCOME_REDUCTION_PCT,
  COUNTER_HACK_DURATION_ADD,
  COUNTER_HACK_JOB_MS,
  COUNTER_HACK_SUCCESS_CHANCE,
  COUNTER_HACK_SUCCESS_DELTA_PP,
  COUNTER_HACK_SUCCESS_FLOOR,
  ELECTORAL_DISINFO_SHIFT_MULT,
  ELECTORAL_INTERFERENCE_COST,
  HIDDEN_PORT_COST,
  HIDDEN_PORT_DURATION_MULT,
  HIDDEN_PORT_SUCCESS_CHANCE_CAP,
  HIDDEN_PORT_SUCCESS_DELTA_PP,
  SABOTAGE_COST,
  SABOTAGE_INCOME_REDUCTION_PCT,
  SABOTAGE_PACKETS_CONSUMED,
  INDUSTRY_SECTOR_LIST,
  NPC_DATA_SALE_PRICE_PER_UNIT,
  SCAM_DURATION_MAX_MINUTES,
  SCAM_DURATION_MIN_MINUTES,
  SCAM_PACKETS_FOR_CAP,
  SCAM_PCT_CAP,
  SCAM_PCT_MIN,
  SPY_SUCCESS_BONUS,
  SPY_SUCCESS_CHANCE_CAP,
} from "@h4ck/shared";
import {
  fetchH4ck,
  forceCompleteHack,
  searchH4ckTargets,
  sellPacketNpc,
  startHack,
} from "../api/client";
import { EntityName } from "../components/EntityName";
import { BusyLabel, LoadingBlock, Skeleton } from "../components/Loading";
import {
  gateH4ckDeepLink,
  matchDeepLinkTarget,
  type H4ckDeepLinkTarget,
} from "../lib/h4ckDeepLink";
import {
  dataHeldOnTarget,
  typeAvailability,
} from "../lib/h4ckTypeAvailability";
import { resolveLoadPhase } from "../lib/loadState";
import { HackJobViz } from "./HackJobViz";
import styles from "./H4CK.module.css";

export type { H4ckDeepLinkTarget };

interface Props {
  onClose: () => void;
  /** Prefill target from UserFaces Hack button; opens on type step. */
  initialTarget?: H4ckDeepLinkTarget | null;
}

type WizardStep = "target" | "type" | "product" | "confirm";

function hackTypeLabel(t: HackType): string {
  if (t === "steal_data") return "STEAL_DATA";
  if (t === "scam") return "SCAM";
  if (t === "spy") return "SPY";
  if (t === "hidden_port") return "HIDDEN_PORT";
  if (t === "sabotage") return "SABOTAGE";
  if (t === "block_services") return "BLOCK_SERVICES";
  if (t === "electoral_interference") return "ELECTORAL_INTERFERENCE";
  if (t === "counter_hack") return "COUNTER_HACK";
  return "DISINFO";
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
      return "player";
    case "npc":
      return "npc";
    case "company":
      return "company";
    case "state":
      return "nation";
    default:
      return kind;
  }
}

function formatHours(hours: number): string {
  if (hours >= 1) return `~${hours}h`;
  return `~${Math.round(hours * 60)}m`;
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
  const [tick, setTick] = useState(0);
  const [celebration, setCelebration] = useState<{
    hackType: HackType;
    label: string;
  } | null>(null);
  const deepLinkAppliedRef = useRef(false);

  const reload = useCallback(async () => {
    const status = await fetchH4ck();
    setData(status);
  }, []);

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
    const gate = gateH4ckDeepLink({
      initialTarget,
      alreadyApplied: deepLinkAppliedRef.current,
      statusReady: data !== null,
      hasActiveJob: Boolean(data?.activeJob),
    });
    if (gate.action !== "apply" || !initialTarget) return;

    deepLinkAppliedRef.current = true;
    setTarget(gate.fallback);
    setTargetCategory(gate.category);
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
    if (!data?.activeJob) return;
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
  }, [data?.activeJob, reload]);

  // Held person data list (Scam) + search (Steal / Spy) / nation list.
  useEffect(() => {
    if (step !== "target" || data?.activeJob) return;

    let cancelled = false;

    if (targetCategory === "person") {
      setHeldBusy(true);
      void searchH4ckTargets({
        kind: "person",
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
    } else {
      setHeldTargets([]);
      setHeldSettled(true);
      setHeldBusy(false);
    }

    const needsQuery =
      targetCategory === "person" || targetCategory === "company";
    const q = targetQuery.trim();
    if (needsQuery && q.length < 1) {
      setTargetResults([]);
      setTargetSearchSettled(true);
      setTargetSearchBusy(false);
      return () => {
        cancelled = true;
      };
    }

    const handle = window.setTimeout(() => {
      setTargetSearchBusy(true);
      void searchH4ckTargets({
        kind: targetCategory,
        q: needsQuery ? q : q || undefined,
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
    }, needsQuery ? 180 : 0);

    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [step, data?.activeJob, targetCategory, targetQuery]);

  function selectTarget(t: HackTarget) {
    setTarget(t);
    setHackType("steal_data");
    setSectorId("");
    setDirection("up");
    setStep("type");
  }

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

  async function onSell(packetId: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await sellPacketNpc(packetId);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sale failed");
    } finally {
      setBusy(false);
    }
  }

  async function onForceComplete(outcome: "succeeded" | "failed") {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const prev = data?.activeJob;
      await forceCompleteHack(outcome);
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

  const phase = resolveLoadPhase({
    loading,
    error,
    settled: data !== null,
    isEmpty: false,
  });
  const packetsPhase = resolveLoadPhase({
    loading,
    error,
    settled: data !== null,
    isEmpty: data !== null && data.packets.length === 0,
  });

  const memPct = data
    ? Math.min(
        100,
        Math.round((data.memory.used / Math.max(1, data.memory.cap)) * 100),
      )
    : 0;

  const jobPct = data?.activeJob
    ? progressPct(data.activeJob.startedAt, data.activeJob.endsAt)
    : 0;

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
          <p className={styles.brandSub}>Ops console · one job at a time</p>
        </div>
        <div className={styles.meters}>
          <span>
            MEM {data ? `${data.memory.used}/${data.memory.cap}` : "-"} ({memPct}
            %)
          </span>
          <div className={styles.heatMeter} aria-label="Heat tracking">
            <span>
              HEAT {data ? `${Math.round(data.tracking * 100)}%` : "-"}
            </span>
            <span className={styles.heatTrack} aria-hidden="true">
              <span
                className={styles.heatFill}
                style={{
                  width: `${data ? Math.round(data.tracking * 100) : 0}%`,
                }}
              />
            </span>
          </div>
        </div>
      </header>

      {data?.policeLockUntil &&
      new Date(data.policeLockUntil).getTime() > Date.now() ? (
        <p className={styles.lockBanner} role="status">
          Police lock until {new Date(data.policeLockUntil).toISOString()}.
          tools offline; chat still works.
        </p>
      ) : null}

      <main className={styles.main}>
        {error ? <p className={styles.error}>{error}</p> : null}

        {phase === "loading" || phase === "idle" ? (
          <LoadingBlock label="Syncing ops console…" />
        ) : null}

        {celebration ? (
          <section className={styles.panel} aria-live="polite">
            <h2 className={styles.panelTitle}>Disinfo landed</h2>
            <HackJobViz hackType="disinfo" />
            <p className={styles.note}>
              Public preference push on {celebration.label}. Check GlobalNews23
              Products.
            </p>
          </section>
        ) : null}

        {data?.activeJob ? (
          <section className={styles.panel} aria-live="polite">
            <h2 className={styles.panelTitle}>Active job</h2>
            <HackJobViz hackType={data.activeJob.hackType} />
            <div className={styles.barTrack} aria-hidden="true">
              <div className={styles.barFill} style={{ width: `${jobPct}%` }} />
            </div>
            <p className={styles.progress}>
              {`> ${hackTypeLabel(data.activeJob.hackType)}`}
              {"\n> target "}
              <EntityName>{data.activeJob.targetLabel}</EntityName>
              {data.activeJob.hackType === "disinfo"
                ? `\n> product ${data.activeJob.disinfoSectorId ?? "-"} · ${data.activeJob.disinfoDirection ?? "-"}`
                : ""}
              {`\n> success ~${Math.round(data.activeJob.successChance * 100)}%`}
              {`\n> remaining ${formatRemaining(data.activeJob.endsAt)}`}
              {`\n> progress ${jobPct}%`}
            </p>
            {data.devCheats ? (
              <div className={styles.devRow} aria-label="Developer cheats">
                <p className={styles.devHint}>
                  DEV - force outcome now (fail heat by target: player{" "}
                  {Math.round(data.constants.heatFailRanges.player.min * 100)}{" "}
                  to{" "}
                  {Math.round(data.constants.heatFailRanges.player.max * 100)}
                  %, company{" "}
                  {Math.round(data.constants.heatFailRanges.company.min * 100)}{" "}
                  to{" "}
                  {Math.round(data.constants.heatFailRanges.company.max * 100)}
                  %, state{" "}
                  {Math.round(data.constants.heatFailRanges.state.min * 100)} to{" "}
                  {Math.round(data.constants.heatFailRanges.state.max * 100)}%,
                  NPC ~
                  {Math.round(data.constants.heatFailRanges.npc * 100)}%)
                </p>
                <div className={styles.devActions}>
                  <button
                    type="button"
                    className={styles.secondary}
                    disabled={busy}
                    aria-busy={busy}
                    onClick={() => void onForceComplete("succeeded")}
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
                    onClick={() => void onForceComplete("failed")}
                  >
                    <BusyLabel
                      busy={busy}
                      idle="Force fail (heat)"
                      pending="Failing…"
                    />
                  </button>
                </div>
              </div>
            ) : null}
          </section>
        ) : data ? (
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
              <button
                type="button"
                className={styles.step}
                data-active={step === "product"}
                disabled={hackType !== "disinfo" || !target}
                onClick={() => setStep("product")}
              >
                3 · Product
              </button>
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
                    <p className={styles.fieldLabel}>Your data (Scam)</p>
                    <p className={styles.searchHint}>
                      People you already hold data on. Sorted by data quantity.
                      Scam uses this list (no search).
                    </p>
                    <div className={styles.targetList} aria-live="polite">
                      {heldBusy && !heldSettled ? (
                        <Skeleton lines={3} tone="row" />
                      ) : null}
                      {heldSettled && heldTargets.length === 0 ? (
                        <p className={styles.empty}>
                          No person data held yet. Steal data first, then Scam.
                        </p>
                      ) : null}
                      {heldTargets.map((t) => {
                        const qty = dataHeldOnTarget(t);
                        return (
                          <button
                            key={`held:${t.kind}:${t.id}`}
                            type="button"
                            className={styles.targetRow}
                            data-selected={
                              target?.id === t.id && target?.kind === t.kind
                            }
                            disabled={Boolean(t.protected)}
                            onClick={() => selectTarget(t)}
                          >
                            <span className={styles.targetLabel}>
                              <EntityName>{t.label}</EntityName>
                            </span>
                            <span className={styles.targetMeta}>
                              {kindUiLabel(t.kind)}
                            </span>
                            {t.protected ? (
                              <span className={styles.badge}>Protected</span>
                            ) : null}
                            <span
                              className={`${styles.badge} ${styles.badgeOk}`}
                            >
                              {qty} data
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <label
                      className={styles.fieldLabel}
                      htmlFor="h4ck-target-search"
                    >
                      Search person (Steal / Spy)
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
                    Nations ranked by power (strongest first).
                  </p>
                ) : null}

                {targetCategory !== "person" ||
                targetQuery.trim().length > 0 ? (
                  <div className={styles.targetList} aria-live="polite">
                    {targetSearchBusy && !targetSearchSettled ? (
                      <Skeleton lines={3} tone="row" />
                    ) : null}
                    {targetSearchSettled && targetResults.length === 0 ? (
                      <p className={styles.empty}>
                        {targetCategory === "nation"
                          ? "No nations available."
                          : targetQuery.trim().length < 1
                            ? "Type to search targets."
                            : "No matching targets."}
                      </p>
                    ) : null}
                    {targetResults.map((t) => (
                      <button
                        key={`${t.kind}:${t.id}`}
                        type="button"
                        className={styles.targetRow}
                        data-selected={
                          target?.id === t.id && target?.kind === t.kind
                        }
                        disabled={Boolean(t.protected)}
                        onClick={() => selectTarget(t)}
                      >
                        <span className={styles.targetLabel}>
                          <EntityName>{t.label}</EntityName>
                        </span>
                        <span className={styles.targetMeta}>
                          {kindUiLabel(t.kind)}
                          {t.power != null ? ` · power ${t.power}` : ""}
                        </span>
                        {t.protected ? (
                          <span className={styles.badge}>Protected</span>
                        ) : null}
                        {dataHeldOnTarget(t) > 0 ? (
                          <span
                            className={`${styles.badge} ${styles.badgeOk}`}
                          >
                            {dataHeldOnTarget(t)} data
                          </span>
                        ) : t.hasUsableIntel ? (
                          <span
                            className={`${styles.badge} ${styles.badgeOk}`}
                          >
                            Intel
                          </span>
                        ) : null}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            {step === "type" && target ? (
              <div className={styles.typeGrid}>
                <p className={styles.confirmLine}>
                  Target: <EntityName>{target.label}</EntityName> (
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
                      hint: "Copy data. Victim stock stays. Blocked if memory full.",
                    },
                    {
                      id: "scam" as const,
                      name: "Scam",
                      hint: `Needs data on the target. Steals ${SCAM_PCT_MIN * 100}% to ${SCAM_PCT_CAP * 100}% of available money (log curve, 1→${SCAM_PACKETS_FOR_CAP} units). Consumes data on success. ~${SCAM_DURATION_MIN_MINUTES} to ${SCAM_DURATION_MAX_MINUTES} min.`,
                    },
                    {
                      id: "spy" as const,
                      name: "Spy",
                      hint: `Unlock encrypted profile intel (snapshot). Free. Same duration as Steal. Success = Steal + ${Math.round(SPY_SUCCESS_BONUS * 100)}pp, capped at ${Math.round(SPY_SUCCESS_CHANCE_CAP * 100)}%. No data required or spent.`,
                    },
                    {
                      id: "disinfo" as const,
                      name: "Disinfo",
                      hint: "Nation × one product × up/down. Public preference push. Shift scales with data held on that nation.",
                    },
                    {
                      id: "hidden_port" as const,
                      name: "Hidden Port",
                      hint: `Costs ${HIDDEN_PORT_COST.toLocaleString("en-US")} at start. Same duration and chance as Steal. On success, your later hits (and your AI Agents) on this target get +${HIDDEN_PORT_SUCCESS_DELTA_PP}pp chance (cap ${Math.round(HIDDEN_PORT_SUCCESS_CHANCE_CAP * 100)}%) and ×${HIDDEN_PORT_DURATION_MULT} duration for 24 hours. Target players are notified only if the plant fails.`,
                    },
                    {
                      id: "sabotage" as const,
                      name: "Sabotage",
                      hint: `Companies only. Costs ${SABOTAGE_COST.toLocaleString("en-US")} at start and consumes ${SABOTAGE_PACKETS_CONSUMED} company data on success. Same duration and chance as Steal. Each success compounds −${SABOTAGE_INCOME_REDUCTION_PCT}% on current daily income for 24 hours (×${(1 - SABOTAGE_INCOME_REDUCTION_PCT / 100).toFixed(2)} per effect, no cap). Seed companies also cut nation recharge the same way.`,
                    },
                    {
                      id: "block_services" as const,
                      name: "Block Services",
                      hint: `Nations only. Costs ${BLOCK_SERVICES_COST.toLocaleString("en-US")} at start. Same duration and chance as Steal. Each success compounds −${BLOCK_SERVICES_INCOME_REDUCTION_PCT}% on current seat income in that nation (and nation recharge) for 24 hours (×${(1 - BLOCK_SERVICES_INCOME_REDUCTION_PCT / 100).toFixed(2)} per effect, no cap). Manual only. Founders with a seat there are notified.`,
                    },
                    {
                      id: "electoral_interference" as const,
                      name: "Electoral Interference",
                      hint: `Nations only. Costs ${ELECTORAL_INTERFERENCE_COST.toLocaleString("en-US")} at start. Same duration and chance as Disinfo. On success, your later Disinfo (and your AI Agents) on this nation get ×${ELECTORAL_DISINFO_SHIFT_MULT} preference shift for 24 hours. Manual only; refresh replaces your prior buff.`,
                    },
                    {
                      id: "counter_hack" as const,
                      name: "Counter-hack",
                      hint: `Free shield service. Self, your company, or other players. Fixed ${Math.round(COUNTER_HACK_JOB_MS / 60_000)} min / ${Math.round(COUNTER_HACK_SUCCESS_CHANCE * 100)}% — no heat on fail. Each success stacks ${COUNTER_HACK_SUCCESS_DELTA_PP}pp success (floor ${Math.round(COUNTER_HACK_SUCCESS_FLOOR * 100)}%) and +${COUNTER_HACK_DURATION_ADD} duration mult for 24 hours. One plant per person per target every 12 hours.`,
                    },
                  ] as const
                ).map((opt) => {
                  const gate = typeAvailability(opt.id, target, data);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      className={styles.typeBtn}
                      data-selected={hackType === opt.id}
                      disabled={!gate.available}
                      title={gate.reason ?? undefined}
                      onClick={() => {
                        if (!gate.available) return;
                        setHackType(opt.id);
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
                  Product for <EntityName>{target.label}</EntityName>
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
                  on <EntityName>{target.label}</EntityName> (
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
                    {new Date(target.counterHackUntil)
                      .toISOString()
                      .slice(0, 16)
                      .replace("T", " ")}{" "}
                    UTC.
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
                      if (
                        hackType === "scam" &&
                        est.packetsHeld != null &&
                        est.scamPct != null &&
                        est.estimatedPayout != null
                      ) {
                        line += `Data ${est.packetsHeld} · take ~${Math.round(est.scamPct * 1000) / 10}% · est. ${est.estimatedPayout}. `;
                        if (est.packetsHeld === 0) {
                          line += "Need ≥1 data unit on this target to start. ";
                        } else {
                          line += `Success consumes that data (up to ${SCAM_PACKETS_FOR_CAP}). `;
                        }
                      }
                      if (hackType === "hidden_port") {
                        line += `Costs ${HIDDEN_PORT_COST.toLocaleString("en-US")} at start. `;
                      }
                      if (hackType === "sabotage") {
                        line += `Costs ${SABOTAGE_COST.toLocaleString("en-US")} at start; consumes ${SABOTAGE_PACKETS_CONSUMED} data on success. `;
                      }
                      if (hackType === "block_services") {
                        line += `Costs ${BLOCK_SERVICES_COST.toLocaleString("en-US")} at start. `;
                      }
                      if (hackType === "electoral_interference") {
                        line += `Costs ${ELECTORAL_INTERFERENCE_COST.toLocaleString("en-US")} at start. `;
                      }
                      if (hackType === "counter_hack") {
                        line += "Free service. ";
                      }
                      return line;
                    }
                    return `ETA ${formatHours(data.approxEasyHackHours)}. `;
                  })()}
                  Server-authoritative. Continues if you close the app.
                  {hackType === "disinfo"
                    ? " Shift uses data held on this nation only (not consumed). Effects are public."
                    : hackType === "spy"
                      ? " Spy unlocks a snapshot of encrypted profile intel. Target players get a UserFaces probe notice."
                      : hackType === "hidden_port"
                        ? " Plants a 24h backdoor for your later hits and AI Agents on this target. Players are notified only if the plant fails."
                        : hackType === "sabotage"
                          ? " Compounds −5% on current daily company income for 24 hours (×0.95 per effect). Founders are notified. Seed companies also cut nation recharge."
                          : hackType === "block_services"
                            ? " Compounds −10% on current seat income in that nation for 24 hours (×0.90 per effect; also cuts nation recharge). Founders with a seat there are notified."
                            : hackType === "electoral_interference"
                              ? " Primes ×2 Disinfo preference shifts for you and your AI Agents on this nation for 24 hours."
                              : hackType === "counter_hack"
                                ? " Free 15-minute / 80% service. Stacked shields sum −15pp and +0.25 duration each. No heat on fail."
                        : data.gamberoDailyTargetLabel
                          ? (
                              <>
                                {" "}
                                Gambero daily:{" "}
                                {data.gamberoDailyObjectiveLabel ?? "Steal data"}{" "}
                                on{" "}
                                <EntityName>
                                  {data.gamberoDailyTargetLabel}
                                </EntityName>
                                .
                              </>
                            )
                          : data.gamberoMissionTargetId
                            ? (
                                <>
                                  {" "}
                                  Gambero wants Steal data on{" "}
                                  <EntityName>
                                    {GAMBERO_MISSION_TARGET_LABEL}
                                  </EntityName>
                                  .
                                </>
                              )
                            : " Free targeting. Gambero jobs arrive via UserFaces chat."}
                </p>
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
                Disk full. Steal data, new Backup, buy data, and Start AI are
                blocked until you free space (sell data to an NPC buyer).
              </p>
            ) : null}
          </section>
        ) : null}

        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>
            Data · NPC sale{" "}
            {data?.constants.npcSalePerUnit ?? NPC_DATA_SALE_PRICE_PER_UNIT}
            ×qty
          </h2>
          {packetsPhase === "loading" || packetsPhase === "idle" ? (
            <Skeleton lines={3} tone="row" />
          ) : null}
          {packetsPhase === "empty" ? (
            <p className={styles.empty}>No data in memory.</p>
          ) : null}
          {packetsPhase === "ready" && data
            ? data.packets.map((p) => (
                <div key={p.id} className={styles.packetRow}>
                  <div className={styles.packetInfo}>
                    <p className={styles.packetTitle}>
                      <EntityName>{p.subjectLabel}</EntityName> · ×{p.qty}
                    </p>
                    <p className={styles.packetMeta}>
                      {p.subjectKind} · {p.source} ·{" "}
                      {p.usableForScamSale ? "usable" : "locked"}
                      {p.backedUp ? " · backed up" : " · at risk"} · no TTL
                    </p>
                  </div>
                  <button
                    type="button"
                    className={styles.secondary}
                    disabled={busy || !p.usableForScamSale}
                    aria-busy={busy}
                    onClick={() => void onSell(p.id)}
                  >
                    <BusyLabel
                      busy={busy}
                      idle={`Sell NPC · ${p.npcSaleQuote}`}
                      pending="Selling…"
                    />
                  </button>
                </div>
              ))
            : null}
        </section>

        <p className={styles.note}>
          Play day {data?.playDays ?? "-"} /{" "}
          {data?.constants.newbieProtectionDays ?? 14}. Newbie shield: &lt;
          {data?.constants.newbieDataThreshold ?? 50} data until then, or until
          CPU level {data?.constants.newbiePowerLevelExit ?? 2}. Disinfo: nation
          data only · public prefs · globe viz.
        </p>
      </main>
    </div>
  );
}

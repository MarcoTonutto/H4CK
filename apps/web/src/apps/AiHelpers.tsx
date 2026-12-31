import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AI_HELPER_HACK_TYPES,
  AI_HELPER_RUN_DAYS_MAX,
  AI_HELPER_RUN_DAYS_MIN,
  BLOCK_SERVICES_COST,
  ELECTORAL_INTERFERENCE_COST,
  HELPER_DATA_YIELD_MAX_LEVEL,
  HELPER_PAUSE_MAX_LEVEL,
  INDUSTRY_SECTOR_LIST,
  SABOTAGE_COST,
  SCAM_PACKETS_FOR_CAP,
  aiHelperHackFitsTarget,
  aiHelperRunCost,
  isAiHelperHackType,
  type AiHelperHackType,
  type AiHelperView,
  type AiHelpersStatusResponse,
  type DisinfoDirection,
  type HackTarget,
  type HackTargetCategory,
  type IndustrySectorId,
  type TargetKind,
} from "@h4ck/shared";
import {
  activateAiHelper,
  buyAiHelper,
  configureAiHelper,
  fetchAiHelpers,
  searchAiHelperTargets,
  stopAiHelper,
  upgradeAiHelperDataYield,
  upgradeAiHelperPause,
} from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { formatDurationMs } from "../lib/formatDuration";
import { formatMoney } from "../lib/formatMoney";
import { resolveLoadPhase } from "../lib/loadState";
import { AiHelperAttackViz } from "./AiHelperAttackViz";
import styles from "./AiHelpers.module.css";

interface Props {
  onClose: () => void;
}

const HACK_LABEL: Record<AiHelperHackType, string> = {
  steal_data: "Steal data",
  scam: "Scam",
  spy: "Spy",
  sabotage: "Sabotage",
  counter_hack: "Counter-hack",
  disinfo: "Disinformation",
  block_services: "Block Services",
  electoral_interference: "Electoral Interference",
};

function categoryForKind(kind: TargetKind): HackTargetCategory {
  if (kind === "company") return "company";
  if (kind === "state") return "nation";
  return "person";
}

function hackCostHint(hackType: AiHelperHackType): string | null {
  if (hackType === "sabotage") {
    return `Each attack costs ${formatMoney(SABOTAGE_COST)} at start, plus the daily run.`;
  }
  if (hackType === "block_services") {
    return `Each attack costs ${formatMoney(BLOCK_SERVICES_COST)} at start, plus the daily run.`;
  }
  if (hackType === "electoral_interference") {
    return `Each attack costs ${formatMoney(ELECTORAL_INTERFERENCE_COST)} at start, plus the daily run.`;
  }
  return null;
}

function targetKindFromHit(hit: HackTarget): TargetKind {
  return hit.kind;
}

function clampDays(value: number): number {
  if (!Number.isFinite(value)) return AI_HELPER_RUN_DAYS_MIN;
  return Math.min(
    AI_HELPER_RUN_DAYS_MAX,
    Math.max(AI_HELPER_RUN_DAYS_MIN, Math.floor(value)),
  );
}

function useNowMs(active: boolean, periodMs = 15_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), periodMs);
    return () => window.clearInterval(id);
  }, [active, periodMs]);
  return now;
}

function helperDuty(helper: AiHelperView): "running" | "idle" {
  return helper.status === "active" ? "running" : "idle";
}

export function AiHelpersApp({ onClose }: Props) {
  const [data, setData] = useState<AiHelpersStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [category, setCategory] = useState<HackTargetCategory>("person");
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<HackTarget[]>([]);
  const [picked, setPicked] = useState<HackTarget | null>(null);
  const [hackType, setHackType] = useState<AiHelperHackType>("steal_data");
  const [packetQty, setPacketQty] = useState(1);
  const [sectorId, setSectorId] = useState<IndustrySectorId | "">("");
  const [direction, setDirection] = useState<DisinfoDirection>("up");
  const [durationDays, setDurationDays] = useState(1);
  const [stopHelper, setStopHelper] = useState<AiHelperView | null>(null);

  const reload = useCallback(async () => {
    const status = await fetchAiHelpers();
    setData(status);
    setSelectedId((current) => current ?? status.helpers[0]?.id ?? null);
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        await reload();
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Could not load AIHelpers",
        );
      } finally {
        setLoading(false);
      }
    })();
  }, [reload]);

  useEffect(() => {
    if (!data?.installed) return;
    const id = window.setInterval(() => {
      void reload().catch(() => undefined);
    }, 4000);
    return () => window.clearInterval(id);
  }, [data?.installed, reload]);

  const selected = data?.helpers.find((row) => row.id === selectedId) ?? null;
  const idle = selected?.status === "idle";
  const nowMs = useNowMs(Boolean(selected?.status === "active"));

  useEffect(() => {
    if (!selected) return;
    if (selected.targetKind) setCategory(categoryForKind(selected.targetKind));
    if (selected.hackType) setHackType(selected.hackType);
    if (selected.packetQty) setPacketQty(selected.packetQty);
    if (selected.disinfoSectorId) {
      setSectorId(selected.disinfoSectorId as IndustrySectorId);
    }
    if (selected.disinfoDirection) setDirection(selected.disinfoDirection);
    if (selected.durationDays) setDurationDays(selected.durationDays);
  }, [selected?.id]);

  useEffect(() => {
    if (!data?.installed) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void searchAiHelperTargets({ kind: category, q: query, limit: 20 })
        .then((res) => {
          if (!cancelled) setHits(res.results);
        })
        .catch(() => {
          if (!cancelled) setHits([]);
        });
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [category, query, data?.installed]);

  const fittingHacks = useMemo(() => {
    if (!picked && !selected?.targetKind) return [...AI_HELPER_HACK_TYPES];
    const kind = picked ? targetKindFromHit(picked) : selected?.targetKind;
    if (!kind) return [...AI_HELPER_HACK_TYPES];
    return AI_HELPER_HACK_TYPES.filter((type) =>
      aiHelperHackFitsTarget(type, kind, {
        ownCompany: Boolean(picked?.ownedByViewer),
        self: false,
      }),
    );
  }, [picked, selected?.targetKind]);

  const phase = resolveLoadPhase({
    loading,
    error,
    settled: Boolean(data),
    isEmpty: false,
  });

  const runningCount =
    data?.helpers.filter((row) => row.status === "active").length ?? 0;

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update helper");
    } finally {
      setBusy(false);
    }
  }

  async function onSaveSetup() {
    if (!selected || !idle) return;
    const target = picked;
    if (!target && !(selected.targetId && selected.targetKind)) {
      setError("Pick a target first.");
      return;
    }
    const targetKind = target ? targetKindFromHit(target) : selected.targetKind!;
    const targetId = target ? target.id : selected.targetId!;
    if (hackType === "disinfo" && !sectorId) {
      setError("Pick a product.");
      return;
    }
    await run(async () => {
      await configureAiHelper({
        helperId: selected.id,
        hackType,
        targetKind,
        targetId,
        ...(hackType === "scam" ? { packetQty } : {}),
        ...(hackType === "disinfo" ? { sectorId, direction } : {}),
      });
    });
  }

  const assignmentLabel = selected?.targetLabel
    ? `${HACK_LABEL[selected.hackType ?? "steal_data"]} on ${selected.targetLabel}`
    : "No target or hack set yet.";

  const runLeft =
    selected?.runEndsAt != null
      ? formatDurationMs(
          Math.max(0, new Date(selected.runEndsAt).getTime() - nowMs),
        )
      : null;

  const nextStrike =
    selected?.status === "active"
      ? selected.activeJob
        ? "is running now"
        : selected.nextAttackAt
          ? `at ${new Date(selected.nextAttackAt).toLocaleTimeString()}`
          : "soon"
      : null;

  return (
    <div
      className={styles.shell}
      data-app="aihelpers"
      role="dialog"
      aria-modal="true"
    >
      <header className={styles.header}>
        <button
          type="button"
          className={styles.home}
          onClick={onClose}
          aria-label="Home"
        >
          Home
        </button>
        <div className={styles.brandBlock}>
          <p className={styles.kicker}>Agent fleet console</p>
          <h1 className={styles.title}>AIHelpers</h1>
        </div>
        <span className={styles.wallet}>
          {data ? formatMoney(data.money) : ""}
        </span>
      </header>
      <div className={styles.body}>
        <p className={styles.deck}>
          Helpers repeat one hack on one target. After each attack ends they
          wait the full pause, then try again.
        </p>
        {phase === "loading" ? (
          <LoadingBlock label="Loading AIHelpers..." />
        ) : null}
        {error ? (
          <div className={styles.error} role="alert">
            {error}
          </div>
        ) : null}

        {data && !data.installed ? (
          <section className={styles.board}>
            <p className={styles.boardKicker}>Store lock</p>
            <h2 className={styles.boardTitle}>Not installed</h2>
            <p className={styles.boardCopy}>
              Buy AIHelpers in Store for 1 000 000. It is not already on the
              home screen.
            </p>
          </section>
        ) : null}

        {data?.installed ? (
          <>
            {data.policeLocked ? (
              <p className={styles.warn}>
                Police lock is active. Helpers cannot start.
              </p>
            ) : null}
            {!data.hasServer ? (
              <p className={styles.warn}>
                A helper run needs a server in ServerHub. You can still buy a
                helper and raise upgrades while it is idle.
              </p>
            ) : null}

            <section className={styles.board}>
              <div className={styles.boardHead}>
                <div>
                  <p className={styles.boardKicker}>Roster</p>
                  <h2 className={styles.boardTitle}>Helpers</h2>
                </div>
                <p className={styles.rosterMeta}>
                  {data.ownedCount}/{data.maxHelpers} units
                  {runningCount > 0 ? ` · ${runningCount} running` : ""}
                </p>
              </div>
              <button
                type="button"
                className={styles.primary}
                disabled={busy || data.nextHelperCost == null}
                onClick={() =>
                  void run(async () => {
                    await buyAiHelper();
                  })
                }
              >
                {busy ? (
                  <BusyLabel busy pending="Buying..." idle="Buy helper" />
                ) : data.nextHelperCost == null ? (
                  "Roster full"
                ) : data.nextHelperCost === 0 ? (
                  "Get first helper"
                ) : (
                  `Buy helper · ${formatMoney(data.nextHelperCost)}`
                )}
              </button>
              {data.helpers.length === 0 ? (
                <p className={styles.boardCopy}>
                  No helpers yet. The first one comes with the app.
                </p>
              ) : (
                <div className={styles.roster} role="list">
                  {data.helpers.map((helper) => {
                    const duty = helperDuty(helper);
                    const selectedCard = helper.id === selectedId;
                    return (
                      <button
                        key={helper.id}
                        type="button"
                        role="listitem"
                        className={
                          selectedCard
                            ? `${styles.unit} ${styles.unitOn}`
                            : styles.unit
                        }
                        onClick={() => setSelectedId(helper.id)}
                      >
                        <span
                          className={
                            duty === "running"
                              ? `${styles.led} ${styles.ledOn}`
                              : styles.led
                          }
                          aria-hidden="true"
                        />
                        <span className={styles.unitId}>
                          Helper {helper.slotIndex}
                        </span>
                        <span className={styles.unitState}>
                          {duty === "running" ? "Running" : "Idle"}
                        </span>
                        <span className={styles.unitJob}>
                          {helper.targetLabel
                            ? `${HACK_LABEL[helper.hackType ?? "steal_data"]} · ${helper.targetLabel}`
                            : "No assignment"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {selected ? (
              <>
                <section className={styles.board}>
                  <div className={styles.boardHead}>
                    <div>
                      <p className={styles.boardKicker}>Selected unit</p>
                      <h2 className={styles.boardTitle}>
                        Helper #{selected.slotIndex}
                      </h2>
                    </div>
                    <span
                      className={
                        selected.status === "active"
                          ? `${styles.chip} ${styles.chipLive}`
                          : styles.chip
                      }
                    >
                      {selected.status === "active" ? "Running" : "Idle"}
                    </span>
                  </div>
                  <p className={styles.assignment}>{assignmentLabel}</p>
                  {selected.activeJob &&
                  isAiHelperHackType(selected.activeJob.hackType) ? (
                    <div
                      className={styles.attack}
                      role="img"
                      aria-label={`${HACK_LABEL[selected.activeJob.hackType]} attack in progress on ${selected.activeJob.targetLabel}`}
                    >
                      <div className={styles.attackHead}>
                        <span>Attack in progress</span>
                        <strong>{HACK_LABEL[selected.activeJob.hackType]}</strong>
                      </div>
                      <AiHelperAttackViz
                        key={selected.activeJob.id}
                        hackType={selected.activeJob.hackType}
                      />
                    </div>
                  ) : null}
                  <dl className={styles.meters}>
                    <div className={styles.meter}>
                      <dt>Pause</dt>
                      <dd>{formatDurationMs(selected.pauseMs)}</dd>
                    </div>
                    <div className={styles.meter}>
                      <dt>Data Yield</dt>
                      <dd>Level {selected.dataYieldLevel}</dd>
                    </div>
                    <div className={styles.meter}>
                      <dt>Steal take</dt>
                      <dd>
                        {selected.stealQtyMin} to {selected.stealQtyMax}
                      </dd>
                    </div>
                    <div className={styles.meter}>
                      <dt>Run</dt>
                      <dd>
                        {selected.status === "active"
                          ? runLeft
                            ? `${runLeft} left`
                            : "soon"
                          : "Idle"}
                      </dd>
                    </div>
                  </dl>
                  <p className={styles.boardCopy}>
                    Pause {formatDurationMs(selected.pauseMs)} after each attack
                    ends. Data Yield level {selected.dataYieldLevel}.
                  </p>
                  {selected.status === "active" ? (
                    <p className={styles.liveLine}>
                      Run ends in {runLeft ?? "soon"}. Next strike {nextStrike}.
                    </p>
                  ) : null}
                  {selected.lastSkipReason ? (
                    <p className={styles.warn}>
                      Last strike skipped: {selected.lastSkipReason}
                    </p>
                  ) : null}
                  {selected.activeJob ? (
                    <p className={styles.liveLine}>
                      Running{" "}
                      {HACK_LABEL[
                        selected.activeJob.hackType as AiHelperHackType
                      ] ?? selected.activeJob.hackType}{" "}
                      on {selected.activeJob.targetLabel}.
                    </p>
                  ) : null}
                </section>

                <section className={styles.board}>
                  <p className={styles.boardKicker}>Assignment</p>
                  <h2 className={styles.boardTitle}>Target and hack</h2>
                  <p className={styles.hint}>
                    Change these only while the helper is idle. Hidden Port is
                    not on this list.
                  </p>
                  {!idle ? (
                    <div className={styles.lockNote}>
                      <p>
                        {assignmentLabel}
                        {selected.hackType === "scam" && selected.packetQty
                          ? ` · ${formatMoney(selected.packetQty)} data units`
                          : ""}
                      </p>
                      <p className={styles.hint}>
                        Stop the run before you change the target or the hack.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div
                        className={styles.seg}
                        role="tablist"
                        aria-label="Target kind"
                      >
                        {(["person", "company", "nation"] as const).map(
                          (kind) => (
                            <button
                              key={kind}
                              type="button"
                              role="tab"
                              aria-selected={category === kind}
                              className={
                                category === kind
                                  ? `${styles.segBtn} ${styles.segOn}`
                                  : styles.segBtn
                              }
                              disabled={busy}
                              onClick={() => {
                                setCategory(kind);
                                setPicked(null);
                              }}
                            >
                              {kind === "person"
                                ? "People"
                                : kind === "company"
                                  ? "Companies"
                                  : "Nations"}
                            </button>
                          ),
                        )}
                      </div>
                      <label className={styles.field}>
                        Search a target
                        <input
                          className={styles.input}
                          value={query}
                          disabled={busy}
                          onChange={(event) => setQuery(event.target.value)}
                          placeholder="Search a target"
                        />
                      </label>
                      <div className={styles.hitList} role="listbox">
                        {hits.length === 0 ? (
                          <p className={styles.hint}>No matching targets.</p>
                        ) : (
                          hits.map((hit) => {
                            const on =
                              (picked?.id ?? selected.targetId) === hit.id;
                            return (
                              <button
                                key={hit.id}
                                type="button"
                                role="option"
                                aria-selected={on}
                                className={
                                  on
                                    ? `${styles.hit} ${styles.hitOn}`
                                    : styles.hit
                                }
                                disabled={busy}
                                onClick={() => {
                                  setPicked(hit);
                                  const kind = targetKindFromHit(hit);
                                  const next = AI_HELPER_HACK_TYPES.find(
                                    (type) =>
                                      aiHelperHackFitsTarget(type, kind),
                                  );
                                  if (next) setHackType(next);
                                }}
                              >
                                <span>{hit.label}</span>
                                {hit.protected ? (
                                  <span className={styles.hitMeta}>
                                    Protected
                                  </span>
                                ) : null}
                              </button>
                            );
                          })
                        )}
                      </div>
                      <p className={styles.fieldLabel}>Hack</p>
                      <div className={styles.hackGrid}>
                        {fittingHacks.map((type) => (
                          <button
                            key={type}
                            type="button"
                            className={
                              hackType === type
                                ? `${styles.hack} ${styles.hackOn}`
                                : styles.hack
                            }
                            disabled={busy}
                            onClick={() => setHackType(type)}
                          >
                            {HACK_LABEL[type]}
                          </button>
                        ))}
                      </div>
                      {hackCostHint(hackType) ? (
                        <p className={styles.hint}>{hackCostHint(hackType)}</p>
                      ) : null}
                      {hackType === "scam" ? (
                        <label className={styles.field}>
                          Data units for this Scam
                          <input
                            className={styles.input}
                            type="number"
                            min={1}
                            max={SCAM_PACKETS_FOR_CAP}
                            value={packetQty}
                            disabled={busy}
                            onChange={(event) =>
                              setPacketQty(Number(event.target.value) || 1)
                            }
                          />
                        </label>
                      ) : null}
                      {hackType === "disinfo" ? (
                        <>
                          <p className={styles.fieldLabel}>Product</p>
                          <div className={styles.productList}>
                            {INDUSTRY_SECTOR_LIST.map((sector) => (
                              <button
                                key={sector.id}
                                type="button"
                                className={
                                  sectorId === sector.id
                                    ? `${styles.product} ${styles.productOn}`
                                    : styles.product
                                }
                                disabled={busy}
                                onClick={() => setSectorId(sector.id)}
                              >
                                {sector.name}
                              </button>
                            ))}
                          </div>
                          <div className={styles.seg}>
                            <button
                              type="button"
                              className={
                                direction === "up"
                                  ? `${styles.segBtn} ${styles.segOn}`
                                  : styles.segBtn
                              }
                              disabled={busy}
                              onClick={() => setDirection("up")}
                            >
                              Push up
                            </button>
                            <button
                              type="button"
                              className={
                                direction === "down"
                                  ? `${styles.segBtn} ${styles.segOn}`
                                  : styles.segBtn
                              }
                              disabled={busy}
                              onClick={() => setDirection("down")}
                            >
                              Push down
                            </button>
                          </div>
                        </>
                      ) : null}
                      <button
                        type="button"
                        className={styles.primary}
                        disabled={busy}
                        onClick={() => void onSaveSetup()}
                      >
                        Save target and hack
                      </button>
                    </>
                  )}
                </section>

                <section className={styles.board}>
                  <p className={styles.boardKicker}>Prepaid duty</p>
                  <h2 className={styles.boardTitle}>Run</h2>
                  {idle ? (
                    <>
                      <p className={styles.fieldLabel}>Days</p>
                      <div className={styles.stepper}>
                        <button
                          type="button"
                          className={styles.stepBtn}
                          disabled={
                            busy || durationDays <= AI_HELPER_RUN_DAYS_MIN
                          }
                          onClick={() =>
                            setDurationDays((days) => clampDays(days - 1))
                          }
                          aria-label="Fewer days"
                        >
                          −
                        </button>
                        <div className={styles.stepValue}>
                          <strong>{durationDays}</strong>
                          <span>
                            day{durationDays === 1 ? "" : "s"}
                          </span>
                        </div>
                        <button
                          type="button"
                          className={styles.stepBtn}
                          disabled={
                            busy || durationDays >= AI_HELPER_RUN_DAYS_MAX
                          }
                          onClick={() =>
                            setDurationDays((days) => clampDays(days + 1))
                          }
                          aria-label="More days"
                        >
                          +
                        </button>
                      </div>
                      <input
                        className={styles.range}
                        type="range"
                        min={AI_HELPER_RUN_DAYS_MIN}
                        max={AI_HELPER_RUN_DAYS_MAX}
                        value={durationDays}
                        disabled={busy}
                        onChange={(event) =>
                          setDurationDays(clampDays(Number(event.target.value)))
                        }
                        aria-label="Run days"
                      />
                    </>
                  ) : (
                    <p className={styles.boardCopy}>
                      This helper is on a prepaid run
                      {selected.durationDays
                        ? ` of ${selected.durationDays} day${
                            selected.durationDays === 1 ? "" : "s"
                          }`
                        : ""}
                      .
                    </p>
                  )}
                  {idle ? (
                    <p className={styles.costLine}>
                      Cost {formatMoney(aiHelperRunCost(durationDays))} for{" "}
                      {durationDays} day{durationDays === 1 ? "" : "s"}.
                    </p>
                  ) : selected.prepaidCost != null &&
                    selected.durationDays != null ? (
                    <p className={styles.costLine}>
                      Cost {formatMoney(selected.prepaidCost)} for{" "}
                      {selected.durationDays} day
                      {selected.durationDays === 1 ? "" : "s"}.
                    </p>
                  ) : null}
                  {idle ? (
                    <button
                      type="button"
                      className={styles.primary}
                      disabled={busy || !selected.hackType}
                      onClick={() =>
                        void run(async () => {
                          await activateAiHelper({
                            helperId: selected.id,
                            durationDays,
                          });
                        })
                      }
                    >
                      Start run
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={styles.danger}
                      disabled={busy}
                      onClick={() => setStopHelper(selected)}
                    >
                      Stop run
                    </button>
                  )}
                </section>

                <section className={styles.board}>
                  <p className={styles.boardKicker}>Tune the unit</p>
                  <h2 className={styles.boardTitle}>Upgrades</h2>
                  <p className={styles.hint}>
                    Upgrade only while the helper is idle. Accountant and Hub
                    Subsidy apply.
                  </p>
                  <div className={styles.upgrade}>
                    <div className={styles.upgradeHead}>
                      <strong>Data Yield</strong>
                      <span>
                        Level {selected.dataYieldLevel} /{" "}
                        {HELPER_DATA_YIELD_MAX_LEVEL}
                      </span>
                    </div>
                    <div
                      className={styles.bar}
                      role="progressbar"
                      aria-valuemin={1}
                      aria-valuemax={HELPER_DATA_YIELD_MAX_LEVEL}
                      aria-valuenow={selected.dataYieldLevel}
                    >
                      <span
                        style={{
                          width: `${
                            (selected.dataYieldLevel /
                              HELPER_DATA_YIELD_MAX_LEVEL) *
                            100
                          }%`,
                        }}
                      />
                    </div>
                    <p className={styles.boardCopy}>
                      Data Yield level {selected.dataYieldLevel}. Steal takes{" "}
                      {selected.stealQtyMin} to {selected.stealQtyMax} data.
                    </p>
                    <button
                      type="button"
                      className={styles.secondary}
                      disabled={
                        !idle || busy || selected.nextDataYieldCostNow == null
                      }
                      onClick={() =>
                        void run(async () => {
                          await upgradeAiHelperDataYield(selected.id);
                        })
                      }
                    >
                      {selected.nextDataYieldCostNow == null
                        ? "Data Yield maxed"
                        : `Raise Data Yield · ${formatMoney(selected.nextDataYieldCostNow)}`}
                    </button>
                  </div>
                  <div className={styles.upgrade}>
                    <div className={styles.upgradeHead}>
                      <strong>Pause</strong>
                      <span>
                        Level {selected.pauseLevel} / {HELPER_PAUSE_MAX_LEVEL}
                      </span>
                    </div>
                    <div
                      className={styles.bar}
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={HELPER_PAUSE_MAX_LEVEL}
                      aria-valuenow={selected.pauseLevel}
                    >
                      <span
                        style={{
                          width: `${
                            (selected.pauseLevel / HELPER_PAUSE_MAX_LEVEL) * 100
                          }%`,
                        }}
                      />
                    </div>
                    <p className={styles.boardCopy}>
                      Pause level {selected.pauseLevel}. Wait{" "}
                      {formatDurationMs(selected.pauseMs)} after each attack.
                    </p>
                    <button
                      type="button"
                      className={styles.secondary}
                      disabled={
                        !idle || busy || selected.nextPauseCostNow == null
                      }
                      onClick={() =>
                        void run(async () => {
                          await upgradeAiHelperPause(selected.id);
                        })
                      }
                    >
                      {selected.nextPauseCostNow == null
                        ? "Pause already 1 hour"
                        : `Shorten pause · ${formatMoney(selected.nextPauseCostNow)}`}
                    </button>
                  </div>
                </section>
              </>
            ) : null}
          </>
        ) : null}
      </div>

      {stopHelper ? (
        <div className={styles.modal} role="dialog" aria-modal="true">
          <div className={styles.modalCard}>
            <h2>Stop this helper?</h2>
            <p>Stopping does not refund the prepaid run.</p>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondary}
                onClick={() => setStopHelper(null)}
              >
                Keep running
              </button>
              <button
                type="button"
                className={styles.danger}
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await stopAiHelper(stopHelper.id);
                    setStopHelper(null);
                  })
                }
              >
                Stop without refund
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

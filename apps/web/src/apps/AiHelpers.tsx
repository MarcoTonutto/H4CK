import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AI_HELPER_HACK_TYPES,
  AI_HELPER_RUN_DAYS_MAX,
  AI_HELPER_RUN_DAYS_MIN,
  BLOCK_SERVICES_COST,
  ELECTORAL_INTERFERENCE_COST,
  INDUSTRY_SECTOR_LIST,
  SABOTAGE_COST,
  SCAM_PACKETS_FOR_CAP,
  aiHelperHackFitsTarget,
  aiHelperRunCost,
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
        ...(hackType === "disinfo"
          ? { sectorId, direction }
          : {}),
      });
    });
  }

  return (
    <div className={styles.shell} data-app="aihelpers" role="dialog" aria-modal="true">
      <header className={styles.header}>
        <button type="button" className={styles.home} onClick={onClose}>
          Home
        </button>
        <div className={styles.brandBlock}>
          <p className={styles.kicker}>Fixed target desk</p>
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
          <section className={styles.panel}>
            <h2>Not installed</h2>
            <p>Buy AIHelpers in Store for 1 000 000. It is not already on the home screen.</p>
          </section>
        ) : null}

        {data?.installed ? (
          <>
            {data.policeLocked ? (
              <p className={styles.warn}>Police lock is active. Helpers cannot start.</p>
            ) : null}
            {!data.hasServer ? (
              <p className={styles.warn}>
                A helper run needs a server in ServerHub. You can still buy a
                helper and raise upgrades while it is idle.
              </p>
            ) : null}

            <section className={styles.panel}>
              <div className={styles.rowHead}>
                <h2>Helpers</h2>
                <button
                  type="button"
                  className={styles.primary}
                  disabled={busy || data.nextHelperCost == null}
                  onClick={() => void run(async () => { await buyAiHelper(); })}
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
              </div>
              {data.helpers.length === 0 ? (
                <p>No helpers yet. The first one comes with the app.</p>
              ) : (
                <div className={styles.slotRow}>
                  {data.helpers.map((helper) => (
                    <button
                      key={helper.id}
                      type="button"
                      className={
                        helper.id === selectedId
                          ? `${styles.slot} ${styles.slotOn}`
                          : styles.slot
                      }
                      onClick={() => setSelectedId(helper.id)}
                    >
                      #{helper.slotIndex}
                      <span>{helper.status === "active" ? "Running" : "Idle"}</span>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {selected ? (
              <>
                <section className={styles.panel}>
                  <h2>Helper #{selected.slotIndex}</h2>
                  <p>
                    {selected.targetLabel
                      ? `${HACK_LABEL[selected.hackType ?? "steal_data"]} on ${selected.targetLabel}`
                      : "No target or hack set yet."}
                  </p>
                  <p>
                    Pause {formatDurationMs(selected.pauseMs)} after each attack
                    ends. Data Yield level {selected.dataYieldLevel}.
                  </p>
                  {selected.status === "active" ? (
                    <p>
                      Run ends in{" "}
                      {selected.runEndsAt
                        ? formatDurationMs(
                            Math.max(
                              0,
                              new Date(selected.runEndsAt).getTime() - Date.now(),
                            ),
                          )
                        : "soon"}
                      . Next strike{" "}
                      {selected.activeJob
                        ? "is running now"
                        : selected.nextAttackAt
                          ? `at ${new Date(selected.nextAttackAt).toLocaleTimeString()}`
                          : "soon"}
                      .
                    </p>
                  ) : null}
                  {selected.lastSkipReason ? (
                    <p className={styles.warn}>
                      Last strike skipped: {selected.lastSkipReason}
                    </p>
                  ) : null}
                  {selected.activeJob ? (
                    <p>
                      Running {HACK_LABEL[(selected.activeJob.hackType as AiHelperHackType)] ?? selected.activeJob.hackType}{" "}
                      on {selected.activeJob.targetLabel}.
                    </p>
                  ) : null}
                </section>

                <section className={styles.panel}>
                  <h2>Target and hack</h2>
                  <p className={styles.hint}>
                    Change these only while the helper is idle. Hidden Port is
                    not on this list.
                  </p>
                  <div className={styles.tabs}>
                    {(["person", "company", "nation"] as const).map((kind) => (
                      <button
                        key={kind}
                        type="button"
                        className={
                          category === kind ? styles.tabOn : styles.tab
                        }
                        disabled={!idle || busy}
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
                    ))}
                  </div>
                  <input
                    className={styles.input}
                    value={query}
                    disabled={!idle || busy}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search a target"
                  />
                  <div className={styles.hitList}>
                    {hits.map((hit) => (
                      <button
                        key={hit.id}
                        type="button"
                        className={
                          (picked?.id ?? selected.targetId) === hit.id
                            ? styles.hitOn
                            : styles.hit
                        }
                        disabled={!idle || busy}
                        onClick={() => {
                          setPicked(hit);
                          const kind = targetKindFromHit(hit);
                          const next = AI_HELPER_HACK_TYPES.find((type) =>
                            aiHelperHackFitsTarget(type, kind),
                          );
                          if (next) setHackType(next);
                        }}
                      >
                        {hit.label}
                      </button>
                    ))}
                  </div>
                  <div className={styles.hackGrid}>
                    {fittingHacks.map((type) => (
                      <button
                        key={type}
                        type="button"
                        className={
                          hackType === type ? styles.hackOn : styles.hack
                        }
                        disabled={!idle || busy}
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
                        disabled={!idle || busy}
                        onChange={(event) =>
                          setPacketQty(Number(event.target.value) || 1)
                        }
                      />
                    </label>
                  ) : null}
                  {hackType === "disinfo" ? (
                    <>
                      <label className={styles.field}>
                        Product
                        <select
                          className={styles.input}
                          value={sectorId}
                          disabled={!idle || busy}
                          onChange={(event) =>
                            setSectorId(event.target.value as IndustrySectorId)
                          }
                        >
                          <option value="">Pick a product</option>
                          {INDUSTRY_SECTOR_LIST.map((sector) => (
                            <option key={sector.id} value={sector.id}>
                              {sector.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className={styles.tabs}>
                        <button
                          type="button"
                          className={direction === "up" ? styles.tabOn : styles.tab}
                          disabled={!idle || busy}
                          onClick={() => setDirection("up")}
                        >
                          Push up
                        </button>
                        <button
                          type="button"
                          className={
                            direction === "down" ? styles.tabOn : styles.tab
                          }
                          disabled={!idle || busy}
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
                    disabled={!idle || busy}
                    onClick={() => void onSaveSetup()}
                  >
                    Save target and hack
                  </button>
                </section>

                <section className={styles.panel}>
                  <h2>Run</h2>
                  <label className={styles.field}>
                    Days
                    <input
                      className={styles.input}
                      type="number"
                      min={AI_HELPER_RUN_DAYS_MIN}
                      max={AI_HELPER_RUN_DAYS_MAX}
                      value={durationDays}
                      disabled={!idle || busy}
                      onChange={(event) =>
                        setDurationDays(Number(event.target.value) || 1)
                      }
                    />
                  </label>
                  <p>
                    Cost {formatMoney(aiHelperRunCost(durationDays))} for{" "}
                    {durationDays} day{durationDays === 1 ? "" : "s"}.
                  </p>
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

                <section className={styles.panel}>
                  <h2>Upgrades</h2>
                  <p className={styles.hint}>
                    Upgrade only while the helper is idle. Accountant and Hub
                    Subsidy apply.
                  </p>
                  <p>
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
                  <p>
                    Pause level {selected.pauseLevel}. Wait{" "}
                    {formatDurationMs(selected.pauseMs)} after each attack.
                  </p>
                  <button
                    type="button"
                    className={styles.secondary}
                    disabled={!idle || busy || selected.nextPauseCostNow == null}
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

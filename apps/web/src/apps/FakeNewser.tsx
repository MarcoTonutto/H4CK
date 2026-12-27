import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  DisinfoDirection,
  FakeNewserHackType,
  FakeNewserStatusResponse,
  HackJobView,
  HackTarget,
  IndustrySectorId,
} from "@h4ck/shared";
import {
  BLOCK_SERVICES_COST,
  BLOCK_SERVICES_INCOME_REDUCTION_PCT,
  ELECTORAL_DISINFO_SHIFT_MULT,
  ELECTORAL_INTERFERENCE_COST,
  INDUSTRY_SECTOR_LIST,
  formatNationPowerLabel,
} from "@h4ck/shared";
import {
  cancelFakeNewserJob,
  fetchFakeNewser,
  startFakeNewser,
} from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { formatDurationMs } from "../lib/formatDuration";
import { formatMoney } from "../lib/formatMoney";
import { resolveLoadPhase } from "../lib/loadState";
import { HackJobViz } from "./HackJobViz";
import styles from "./FakeNewser.module.css";

interface Props {
  onClose: () => void;
  initialNationId?: string | null;
  initialHackType?: FakeNewserHackType | null;
}

function formatRemaining(endsAt: string): string {
  const ms = Math.max(0, new Date(endsAt).getTime() - Date.now());
  const totalMin = Math.ceil(ms / 60_000);
  if (totalMin < 60) return `${totalMin} min`;
  const hours = Math.floor(totalMin / 60);
  const min = totalMin % 60;
  return min === 0 ? `${hours} h` : `${hours} h ${min} min`;
}

function progressPct(startedAt: string, endsAt: string): number {
  const start = new Date(startedAt).getTime();
  const end = new Date(endsAt).getTime();
  if (end <= start) return 100;
  return Math.max(
    0,
    Math.min(100, Math.round(((Date.now() - start) / (end - start)) * 100)),
  );
}

function jobLabel(hackType: string): string {
  if (hackType === "block_services") return "Block Services";
  if (hackType === "electoral_interference") return "Electoral Interference";
  return "Disinformation";
}

const ACTIONS: Array<{
  id: FakeNewserHackType;
  name: string;
  hint: string;
  details: string;
}> = [
  {
    id: "disinfo",
    name: "Disinformation",
    hint: "Push a nation's public preference on one product.",
    details:
      "Pick one product and up or down. More data on that nation means a bigger shift. The data is not spent.",
  },
  {
    id: "block_services",
    name: "Block Services",
    hint: "Cut company seat income in a nation for a day.",
    details: `Costs ${BLOCK_SERVICES_COST.toLocaleString("en-US")} when you start. Same duration and chance as Steal. Each success cuts seat income in that nation by another ${BLOCK_SERVICES_INCOME_REDUCTION_PCT}% for 24 hours.`,
  },
  {
    id: "electoral_interference",
    name: "Electoral Interference",
    hint: "Make your next Disinformation on this nation hit harder.",
    details: `Costs ${ELECTORAL_INTERFERENCE_COST.toLocaleString("en-US")} when you start. Same duration and chance as Disinformation. On success, later Disinformation on this nation hits ${ELECTORAL_DISINFO_SHIFT_MULT === 2 ? "twice" : `${ELECTORAL_DISINFO_SHIFT_MULT}x`} as hard for 24 hours.`,
  },
];

function CommandGlobe({ live }: { live: boolean }) {
  return (
    <div
      className={styles.globe}
      data-live={live ? "true" : "false"}
      aria-hidden="true"
    >
      <div className={styles.globeHalo} />
      <div className={styles.globeSphere}>
        <div className={styles.globeGrid} />
        <div className={styles.globeMeridian} />
        <div className={styles.globeEquator} />
        <span className={styles.globePulse} />
        <span className={`${styles.globePulse} ${styles.globePulseLate}`} />
      </div>
      <div className={styles.globeSweep} />
    </div>
  );
}

export function FakeNewserApp({
  onClose,
  initialNationId = null,
  initialHackType = null,
}: Props) {
  const [data, setData] = useState<FakeNewserStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [nation, setNation] = useState<HackTarget | null>(null);
  const [hackType, setHackType] = useState<FakeNewserHackType>(
    initialHackType ?? "disinfo",
  );
  const [sectorId, setSectorId] = useState<IndustrySectorId | "">("");
  const [direction, setDirection] = useState<DisinfoDirection>("up");
  const [cancelJob, setCancelJob] = useState<HackJobView | null>(null);
  const [tick, setTick] = useState(0);

  const reload = useCallback(async () => {
    setData(await fetchFakeNewser());
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        await reload();
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Could not load FakeNewser",
        );
      } finally {
        setLoading(false);
      }
    })();
  }, [reload]);

  useEffect(() => {
    if (!data?.nations.length || !initialNationId || nation) return;
    const found = data.nations.find((row) => row.id === initialNationId);
    if (found) setNation(found);
  }, [data, initialNationId, nation]);

  useEffect(() => {
    if ((data?.activeJobs.length ?? 0) === 0) return;
    const id = window.setInterval(() => {
      setTick((n) => n + 1);
      void reload().catch(() => undefined);
    }, 4000);
    return () => window.clearInterval(id);
  }, [data?.activeJobs.length, reload]);

  const nations = useMemo(() => {
    const list = data?.nations ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter((row) => row.label.toLowerCase().includes(q));
  }, [data?.nations, query]);

  const slotsFull =
    data != null && data.manualHackSlotsUsed >= data.manualHackSlotCap;

  const phase = resolveLoadPhase({
    loading,
    error,
    settled: Boolean(data),
    isEmpty: false,
  });

  function actionGate(type: FakeNewserHackType): string | null {
    if (!data || !nation) return "Pick a nation first.";
    if (slotsFull) return "All manual hack slots are busy. Finish one first.";
    if (type === "block_services" && data.money < BLOCK_SERVICES_COST) {
      return `Need ${BLOCK_SERVICES_COST.toLocaleString("en-US")} money.`;
    }
    if (
      type === "electoral_interference" &&
      data.money < ELECTORAL_INTERFERENCE_COST
    ) {
      return `Need ${ELECTORAL_INTERFERENCE_COST.toLocaleString("en-US")} money.`;
    }
    return null;
  }

  async function onStart() {
    if (!nation || busy) return;
    const reason = actionGate(hackType);
    if (reason) {
      setError(reason);
      return;
    }
    if (hackType === "disinfo" && !sectorId) {
      setError("Pick a product.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await startFakeNewser({
        hackType,
        targetId: nation.id,
        ...(hackType === "disinfo"
          ? { sectorId, direction }
          : {}),
      });
      setNation(null);
      setSectorId("");
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start the job");
    } finally {
      setBusy(false);
    }
  }

  async function onCancel() {
    if (!cancelJob || busy) return;
    setBusy(true);
    setError(null);
    try {
      await cancelFakeNewserJob(cancelJob.id);
      setCancelJob(null);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not cancel");
    } finally {
      setBusy(false);
    }
  }

  const estimate =
    nation && hackType === "disinfo"
      ? nation.estimates?.disinfo
      : nation && hackType === "block_services"
        ? nation.estimates?.block_services
        : nation?.estimates?.electoral_interference;

  const liveJobs = data?.activeJobs.length ?? 0;
  const lamp = !data
    ? "Standby"
    : liveJobs > 0
      ? "Live ops"
      : slotsFull
        ? "Slots full"
        : "Ready";

  return (
    <div className={styles.shell} data-app="fakenewser">
      <header className={styles.header}>
        <button type="button" className={styles.back} onClick={onClose}>
          Home
        </button>
        <div className={styles.brand}>
          <p className={styles.kicker}>Global command</p>
          <h1 className={styles.title}>FakeNewser</h1>
        </div>
        <span className={styles.wallet}>
          {data ? formatMoney(data.money) : ""}
        </span>
      </header>
      <div className={styles.body}>
        <section className={styles.board} aria-label="World command status">
          <CommandGlobe live={liveJobs > 0} />
          <div className={styles.boardMeta}>
            <p className={styles.lamp} data-state={liveJobs > 0 ? "live" : "ready"}>
              <span className={styles.lampDot} />
              {lamp}
            </p>
            <p className={styles.boardLine}>
              {data
                ? `${data.nations.length} nations on the board`
                : "Linking world feed"}
            </p>
            <p className={styles.boardLine}>
              {data
                ? `Manual slots ${data.manualHackSlotsUsed} / ${data.manualHackSlotCap}`
                : "Manual slots --"}
            </p>
          </div>
        </section>
        <p className={styles.deck}>
          One nation at a time. Disinformation, Block Services, and Electoral
          Interference. Steal, Scam, and Hidden Port on nations stay in H4CK.
        </p>
        {phase === "loading" ? (
          <LoadingBlock label="Loading FakeNewser..." />
        ) : null}
        {error ? (
          <div className={styles.error} role="alert">
            {error}
          </div>
        ) : null}

        {data && data.activeJobs.length > 0 ? (
          <section className={styles.panel} aria-live="polite">
            <h2>Live operations</h2>
            {data.activeJobs.map((job) => {
              const pct = progressPct(job.startedAt, job.endsAt);
              void tick;
              return (
                <article key={job.id} className={styles.jobCard}>
                  <HackJobViz hackType={job.hackType} />
                  <p className={styles.jobLine}>
                    {jobLabel(job.hackType)} on {job.targetLabel}
                    {job.hackType === "disinfo"
                      ? ` · ${job.disinfoSectorId ?? ""} ${job.disinfoDirection ?? ""}`
                      : ""}
                  </p>
                  <div
                    className={styles.meter}
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={pct}
                    aria-label={`${jobLabel(job.hackType)} progress`}
                  >
                    <span style={{ width: `${pct}%` }} />
                  </div>
                  <p className={styles.meta}>
                    {pct}% · {formatRemaining(job.endsAt)} left · success ~
                    {Math.round(job.successChance * 100)}%
                  </p>
                  <button
                    type="button"
                    className={styles.secondary}
                    disabled={busy}
                    onClick={() => setCancelJob(job)}
                  >
                    Cancel
                  </button>
                </article>
              );
            })}
          </section>
        ) : null}

        {data && !nation ? (
          <section className={styles.panel}>
            <h2>Select nation</h2>
            <label className={styles.label} htmlFor="fakenewser-search">
              Search nations
            </label>
            <input
              id="fakenewser-search"
              className={styles.input}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Nation name"
            />
            <ul className={styles.nationList}>
              {nations.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    className={styles.nationBtn}
                    onClick={() => {
                      setNation(row);
                      setError(null);
                    }}
                  >
                    <strong>{row.label}</strong>
                    <span>
                      {typeof row.power === "number"
                        ? formatNationPowerLabel(row.power)
                        : "Nation"}
                      {(row.estimates?.scam?.packetsHeld ?? 0) > 0
                        ? ` · ${row.estimates?.scam?.packetsHeld} data held`
                        : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {data && nation ? (
          <section className={styles.panel}>
            <p className={styles.theater}>Active theater</p>
            <h2>{nation.label}</h2>
            <button
              type="button"
              className={styles.secondary}
              onClick={() => setNation(null)}
            >
              Change nation
            </button>
            <div className={styles.actions}>
              {ACTIONS.map((action) => {
                const reason = actionGate(action.id);
                return (
                  <button
                    key={action.id}
                    type="button"
                    className={styles.actionBtn}
                    data-selected={hackType === action.id}
                    disabled={Boolean(reason)}
                    title={reason ?? undefined}
                    onClick={() => {
                      if (reason) return;
                      setHackType(action.id);
                    }}
                  >
                    <strong>{action.name}</strong>
                    <span>{action.hint}</span>
                    <em>{reason ?? action.details}</em>
                  </button>
                );
              })}
            </div>
            {hackType === "disinfo" ? (
              <>
                <label className={styles.label} htmlFor="fakenewser-sector">
                  Product
                </label>
                <select
                  id="fakenewser-sector"
                  className={styles.input}
                  value={sectorId}
                  onChange={(e) =>
                    setSectorId(e.target.value as IndustrySectorId | "")
                  }
                >
                  <option value="">Select product</option>
                  {INDUSTRY_SECTOR_LIST.map((sector) => (
                    <option key={sector.id} value={sector.id}>
                      {sector.name}
                    </option>
                  ))}
                </select>
                <label className={styles.label} htmlFor="fakenewser-dir">
                  Direction
                </label>
                <select
                  id="fakenewser-dir"
                  className={styles.input}
                  value={direction}
                  onChange={(e) =>
                    setDirection(e.target.value as DisinfoDirection)
                  }
                >
                  <option value="up">Push up</option>
                  <option value="down">Push down</option>
                </select>
              </>
            ) : null}
            {estimate ? (
              <p className={styles.meta}>
                Success ~{Math.round(estimate.successChance * 100)}% · about{" "}
                {formatDurationMs(estimate.durationMs)}
              </p>
            ) : null}
            <button
              type="button"
              className={styles.primary}
              disabled={busy || Boolean(actionGate(hackType))}
              onClick={() => void onStart()}
            >
              <BusyLabel busy={busy} idle="Execute" pending="Starting" />
            </button>
          </section>
        ) : null}
      </div>
      {cancelJob ? (
        <div className={styles.modal} role="dialog" aria-modal="true">
          <div className={styles.modalCard}>
            <p>Cancel this order? Start costs come back. Nothing hits the nation.</p>
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondary}
                disabled={busy}
                onClick={() => setCancelJob(null)}
              >
                Keep running
              </button>
              <button
                type="button"
                className={styles.primary}
                disabled={busy}
                onClick={() => void onCancel()}
              >
                Cancel and refund
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

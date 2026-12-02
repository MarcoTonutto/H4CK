import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  H4ckStatusResponse,
  HackTarget,
  HackType,
  TargetKind,
} from "@h4ck/shared";
import {
  fetchH4ck,
  forceCompleteHack,
  sellPacketNpc,
  startHack,
} from "../api/client";
import { BusyLabel, LoadingBlock, Skeleton } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import { HackJobViz } from "./HackJobViz";
import styles from "./H4CK.module.css";

interface Props {
  onClose: () => void;
}

type WizardStep = "type" | "target" | "confirm";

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

export function H4CKApp({ onClose }: Props) {
  const [data, setData] = useState<H4ckStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<WizardStep>("type");
  const [hackType, setHackType] = useState<HackType>("steal_data");
  const [target, setTarget] = useState<HackTarget | null>(null);
  const [tick, setTick] = useState(0);

  const reload = useCallback(async () => {
    const status = await fetchH4ck();
    setData(status);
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

  const filteredTargets = useMemo(() => {
    if (!data) return [];
    return data.targets.filter((t) => {
      if (hackType === "scam") return t.hasUsableIntel && !t.protected;
      return true;
    });
  }, [data, hackType]);

  async function onStart() {
    if (!target || busy) return;
    setBusy(true);
    setError(null);
    try {
      await startHack({
        hackType,
        targetId: target.id,
        targetKind: target.kind as TargetKind,
      });
      setStep("type");
      setTarget(null);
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
      await forceCompleteHack(outcome);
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
        <button type="button" className={styles.back} onClick={onClose}>
          ← Home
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

        {data?.activeJob ? (
          <section className={styles.panel} aria-live="polite">
            <h2 className={styles.panelTitle}>Active job</h2>
            <HackJobViz hackType={data.activeJob.hackType} />
            <div className={styles.barTrack} aria-hidden="true">
              <div className={styles.barFill} style={{ width: `${jobPct}%` }} />
            </div>
            <p className={styles.progress}>
              {`> ${data.activeJob.hackType === "steal_data" ? "STEAL_DATA" : "SCAM"}`}
              {`\n> target ${data.activeJob.targetLabel}`}
              {`\n> success ~${Math.round(data.activeJob.successChance * 100)}%`}
              {`\n> remaining ${formatRemaining(data.activeJob.endsAt)}`}
              {`\n> progress ${jobPct}%`}
            </p>
            {data.devCheats ? (
              <div className={styles.devRow} aria-label="Developer cheats">
                <p className={styles.devHint}>
                  DEV - force outcome now (fail heat by target: player{" "}
                  {Math.round(data.constants.heatFailRanges.player.min * 100)}–
                  {Math.round(data.constants.heatFailRanges.player.max * 100)}
                  %, company{" "}
                  {Math.round(data.constants.heatFailRanges.company.min * 100)}–
                  {Math.round(data.constants.heatFailRanges.company.max * 100)}
                  %, state{" "}
                  {Math.round(data.constants.heatFailRanges.state.min * 100)}–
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
                data-active={step === "type"}
                onClick={() => setStep("type")}
              >
                1 · Type
              </button>
              <button
                type="button"
                className={styles.step}
                data-active={step === "target"}
                disabled={!hackType}
                onClick={() => setStep("target")}
              >
                2 · Target
              </button>
              <button
                type="button"
                className={styles.step}
                data-active={step === "confirm"}
                disabled={!target}
                onClick={() => setStep("confirm")}
              >
                3 · Confirm
              </button>
            </div>

            {step === "type" ? (
              <div className={styles.typeGrid}>
                <button
                  type="button"
                  className={styles.typeBtn}
                  data-selected={hackType === "steal_data"}
                  disabled={Boolean(data?.memory.blocks.stealData)}
                  onClick={() => {
                    setHackType("steal_data");
                    setTarget(null);
                    setStep("target");
                  }}
                >
                  <span className={styles.typeName}>Steal data</span>
                  <span className={styles.typeHint}>
                    Copy packets. Victim stock stays. Blocked if memory full.
                  </span>
                </button>
                <button
                  type="button"
                  className={styles.typeBtn}
                  data-selected={hackType === "scam"}
                  onClick={() => {
                    setHackType("scam");
                    setTarget(null);
                    setStep("target");
                  }}
                >
                  <span className={styles.typeName}>Scam</span>
                  <span className={styles.typeHint}>
                    Needs usable intel. Takes money (min 500). Does not consume
                    the packet.
                  </span>
                </button>
              </div>
            ) : null}

            {step === "target" ? (
              <div className={styles.targetList}>
                {filteredTargets.length === 0 ? (
                  <p className={styles.empty}>
                    {hackType === "scam"
                      ? "No targets with usable intel. Steal data first."
                      : "No targets available."}
                  </p>
                ) : (
                  filteredTargets.map((t) => (
                    <button
                      key={`${t.kind}:${t.id}`}
                      type="button"
                      className={styles.targetRow}
                      data-selected={target?.id === t.id}
                      disabled={Boolean(t.protected)}
                      onClick={() => {
                        setTarget(t);
                        setStep("confirm");
                      }}
                    >
                      <span className={styles.targetLabel}>{t.label}</span>
                      <span className={styles.targetMeta}>{t.kind}</span>
                      {t.protected ? (
                        <span className={styles.badge}>Protected</span>
                      ) : null}
                      {t.hasUsableIntel ? (
                        <span className={`${styles.badge} ${styles.badgeOk}`}>
                          Intel
                        </span>
                      ) : null}
                    </button>
                  ))
                )}
              </div>
            ) : null}

            {step === "confirm" && target ? (
              <div className={styles.confirmBox}>
                <p className={styles.confirmLine}>
                  Run{" "}
                  <strong className={styles.mono}>
                    {hackType === "steal_data" ? "STEAL_DATA" : "SCAM"}
                  </strong>{" "}
                  on <strong>{target.label}</strong> ({target.kind}).
                </p>
                <p className={styles.note}>
                  {(() => {
                    const est = target.estimates?.[hackType];
                    if (est) {
                      return `Success ~${Math.round(est.successChance * 100)}% · ETA ${formatDurationMs(est.durationMs)}. `;
                    }
                    return `ETA ${formatHours(data.approxEasyHackHours)}. `;
                  })()}
                  Server-authoritative. Continues if you close the app.
                  {data.gamberoDailyTargetLabel
                    ? ` Gambero daily: ${data.gamberoDailyObjectiveLabel ?? "Steal data"} on ${data.gamberoDailyTargetLabel}.`
                    : data.gamberoMissionTargetId
                      ? ` Gambero wants Steal data on ${data.gamberoMissionTargetId}.`
                      : " Free targeting. Gambero jobs arrive via UserFaces chat."}
                </p>
                <button
                  type="button"
                  className={styles.primary}
                  disabled={busy}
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
                blocked until you free space (sell or delete packets).
              </p>
            ) : null}
          </section>
        ) : null}

        <section className={styles.panel}>
          <h2 className={styles.panelTitle}>
            Packets · NPC sale {data?.constants.npcSalePerUnit ?? 200}×qty
          </h2>
          {packetsPhase === "loading" || packetsPhase === "idle" ? (
            <Skeleton lines={3} tone="row" />
          ) : null}
          {packetsPhase === "empty" ? (
            <p className={styles.empty}>No data packets in memory.</p>
          ) : null}
          {packetsPhase === "ready" && data
            ? data.packets.map((p) => (
                <div key={p.id} className={styles.packetRow}>
                  <div className={styles.packetInfo}>
                    <p className={styles.packetTitle}>
                      {p.subjectLabel} · ×{p.qty}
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
          {data?.constants.newbieProtectionDays ?? 30}. Newbie shield: &lt;
          {data?.constants.newbieDataThreshold ?? 50} data until then. No
          Disinformation in this build.
        </p>
      </main>
    </div>
  );
}

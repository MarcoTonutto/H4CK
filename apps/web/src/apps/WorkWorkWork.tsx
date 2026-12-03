import { useCallback, useEffect, useState } from "react";
import type { WorkStatusResponse } from "@h4ck/shared";
import { fetchWorkStatus, quitJob, takeJob } from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./WorkWorkWork.module.css";

interface Props {
  onClose: () => void;
}

export function WorkWorkWorkApp({ onClose }: Props) {
  const [data, setData] = useState<WorkStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKind, setBusyKind] = useState<"take" | "quit" | null>(null);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    const status = await fetchWorkStatus();
    setData(status);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    reload()
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load jobs");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  async function onTake(jobId: string) {
    if (busyKind) return;
    setBusyKind("take");
    setBusyJobId(jobId);
    setError(null);
    try {
      await takeJob(jobId);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not apply");
    } finally {
      setBusyKind(null);
      setBusyJobId(null);
    }
  }

  async function onQuit() {
    if (busyKind) return;
    setBusyKind("quit");
    setError(null);
    try {
      await quitJob();
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resign");
    } finally {
      setBusyKind(null);
    }
  }

  const phase = resolveLoadPhase({
    loading,
    error,
    settled: data !== null,
    isEmpty: data !== null && data.jobs.length === 0,
  });

  return (
    <div className={styles.shell} data-app="workworkwork" role="dialog" aria-modal="true">
      <header className={styles.topbar}>
        <button
          type="button"
          className={styles.homeLink}
          onClick={onClose}
          aria-label="Home"
        >
          ← Home
        </button>
        <span className={styles.portalId}>Portal ID: WWW-2004-PUB</span>
      </header>

      <div className={styles.banner}>
        <strong>NATIONAL EMPLOYMENT PORTAL</strong>
        <span> - Public Employment Service (beta since 2004)</span>
      </div>

      <div className={styles.marquee}>
        Welcome citizen. Please disable popup blockers. Best viewed in Internet
        Explorer 6. This site is funded by the Ministry of Labour Continuity.
      </div>

      <main className={styles.main}>
        <h1 className={styles.h1}>WorkWorkWork - Job listings</h1>
        <p className={styles.blurb}>
          One active job only. Full salary is credited automatically when you
          sign in each UTC day. If you miss a day, you receive{" "}
          {data ? Math.round(data.partialRate * 100) : 30}% at 00:00 UTC
          (max {data?.absenceCapDays ?? 30} absence days).
        </p>

        {phase === "loading" || phase === "idle" ? (
          <LoadingBlock label="Loading employment status…" size={18} />
        ) : null}

        {phase === "ready" || phase === "empty" ? (
          data?.employment.activeJob ? (
            <div className={styles.current}>
              <p className={styles.currentTitle}>Current employment</p>
              <p>
                <b>{data.employment.activeJob.name}</b> -{" "}
                {data.employment.activeJob.dailySalary} / day
              </p>
              <p className={styles.meta}>
                Today&apos;s salary:{" "}
                {data.employment.todaySalaryPaid ? "paid" : "pending"} · Absence
                streak: {data.employment.salaryAbsenceDays}/
                {data.absenceCapDays}
              </p>
              <button
                type="button"
                className={styles.resign}
                disabled={busyKind !== null}
                aria-busy={busyKind === "quit"}
                onClick={() => void onQuit()}
              >
                <BusyLabel
                  busy={busyKind === "quit"}
                  idle="Resign from current job"
                  pending="Resigning…"
                />
              </button>
            </div>
          ) : (
            <p className={styles.unemployed}>
              Status: <b>UNEMPLOYED</b>. Select a vacancy below.
            </p>
          )
        ) : null}

        {error ? <p className={styles.error}>{error}</p> : null}

        {phase === "loading" || phase === "idle" ? (
          <p className={styles.loading}>Loading listings…</p>
        ) : (
          <table className={styles.table}>
            <caption>Available public vacancies</caption>
            <thead>
              <tr>
                <th>Position</th>
                <th>Pay / day</th>
                <th>Benefit note</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {(data?.jobs ?? []).map((job) => {
                const isActive = data?.employment.activeJobId === job.id;
                return (
                  <tr
                    key={job.id}
                    className={isActive ? styles.activeRow : undefined}
                  >
                    <td>{job.name}</td>
                    <td>{job.dailySalary}</td>
                    <td>
                      {job.perk}
                      {job.perkDeferred ? " (not active in alpha)" : ""}
                    </td>
                    <td>
                      <button
                        type="button"
                        className={styles.apply}
                        disabled={busyKind !== null || isActive}
                        aria-busy={busyJobId === job.id}
                        onClick={() => void onTake(job.id)}
                      >
                        {isActive ? (
                          "Employed"
                        ) : (
                          <BusyLabel
                            busy={busyJobId === job.id}
                            idle="Apply"
                            pending="Applying…"
                          />
                        )}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {phase === "empty" ? (
          <p className={styles.loading}>No public vacancies listed.</p>
        ) : null}

        <p className={styles.companyNote}>
          Looking for a job at a <b>player-founded company</b>? Those vacancies
          live in <b>Entrepeniour</b> (Store unlock). NPC listings above are the
          public service only.
        </p>

        <p className={styles.footer}>
          Last updated: never · Counter visitors: 00048291 ·{" "}
          <a className={styles.link} href="#top">
            Accessibility statement (broken)
          </a>
        </p>
      </main>
    </div>
  );
}

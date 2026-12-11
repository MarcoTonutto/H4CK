import { useCallback, useEffect, useMemo, useState } from "react";
import {
  balanceSeriesFromLedger,
  type CompanyBoardListing,
  type WorkCompanyBoardResponse,
  type WorkEmployerDeskResponse,
  type WorkStatusResponse,
} from "@h4ck/shared";
import {
  applyToCompany,
  fetchWorkCompanyBoard,
  fetchWorkEmployerDesk,
  fetchWorkStatus,
  leaveCompany,
  quitJob,
  takeJob,
} from "../api/client";
import { CashflowChart } from "../components/CashflowChart";
import { PlayerName } from "../components/PlayerName";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./WorkWorkWork.module.css";

interface Props {
  onClose: () => void;
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function formatMod(mod: number): string {
  return `×${mod.toFixed(2)}`;
}

export function WorkWorkWorkApp({ onClose }: Props) {
  const [data, setData] = useState<WorkStatusResponse | null>(null);
  const [board, setBoard] = useState<WorkCompanyBoardResponse | null>(null);
  const [employer, setEmployer] = useState<WorkEmployerDeskResponse | null>(
    null,
  );
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKind, setBusyKind] = useState<"take" | "quit" | "apply" | "leave" | null>(
    null,
  );
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [busyCompanyId, setBusyCompanyId] = useState<string | null>(null);

  const reloadCore = useCallback(async () => {
    const [status, desk] = await Promise.all([
      fetchWorkStatus(),
      fetchWorkEmployerDesk(),
    ]);
    setData(status);
    setEmployer(desk);
    return status;
  }, []);

  const reloadBoard = useCallback(async (query: string) => {
    const next = await fetchWorkCompanyBoard(query);
    setBoard(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([reloadCore(), reloadBoard("")])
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
  }, [reloadBoard, reloadCore]);

  useEffect(() => {
    let cancelled = false;
    const handle = window.setTimeout(() => {
      reloadBoard(search).catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Company search failed",
          );
        }
      });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [reloadBoard, search]);

  async function onTake(jobId: string) {
    if (busyKind) return;
    setBusyKind("take");
    setBusyJobId(jobId);
    setError(null);
    try {
      await takeJob(jobId);
      await reloadCore();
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
      await reloadCore();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resign");
    } finally {
      setBusyKind(null);
    }
  }

  async function onApplyCompany(companyId: string) {
    if (busyKind) return;
    setBusyKind("apply");
    setBusyCompanyId(companyId);
    setError(null);
    try {
      await applyToCompany({ companyId });
      await Promise.all([reloadCore(), reloadBoard(search)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not apply");
    } finally {
      setBusyKind(null);
      setBusyCompanyId(null);
    }
  }

  async function onLeaveCompany() {
    if (busyKind || !employer?.canLeave) return;
    setBusyKind("leave");
    setError(null);
    try {
      await leaveCompany();
      await Promise.all([reloadCore(), reloadBoard(search)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not leave");
    } finally {
      setBusyKind(null);
    }
  }

  const employedAtPlayerCompany = data?.playerCompany.role === "employee";
  const ownsPlayerCompany = data?.playerCompany.role === "owner";
  const showGenericJobs = !employedAtPlayerCompany && !ownsPlayerCompany;
  const showEmployeeDesk = Boolean(
    employedAtPlayerCompany && employer?.employed && employer.company,
  );

  const phase = resolveLoadPhase({
    loading,
    error,
    settled: data !== null,
    isEmpty: data !== null && data.jobs.length === 0,
  });

  const balancePoints = useMemo(
    () =>
      employer?.company
        ? balanceSeriesFromLedger(employer.company.finance.recentLedger)
        : [],
    [employer],
  );

  const canApply =
    board &&
    !board.employedAtPlayerCompany &&
    !board.ownsCompany &&
    board.myApplications.length === 0;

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
        <h1 className={styles.h1}>
          {showEmployeeDesk
            ? "WorkWorkWork - Employee desk"
            : "WorkWorkWork - Job listings"}
        </h1>
        <p className={styles.blurb}>
          {showEmployeeDesk ? (
            <>
              Public NPC jobs are unavailable while you work at a player
              company. Leave the company below to see public vacancies again.
              Search and rankings stay available.
            </>
          ) : ownsPlayerCompany ? (
            <>
              You already run a player company, so public NPC jobs are closed
              for this account. Boss tools stay in Entrepeniour. Search and
              rankings remain below.
            </>
          ) : (
            <>
              Take a job and get paid every day. Joining a player company
              replaces the public job.
            </>
          )}
        </p>
        {!showEmployeeDesk && !ownsPlayerCompany ? (
          <details className={styles.rulesDetails}>
            <summary>Details</summary>
            <p className={styles.blurb}>
              Full pay lands when you sign in each game day. If you miss a day,
              you still get{" "}
              {data ? Math.round(data.partialRate * 100) : 30}% at midnight
              (up to {data?.absenceCapDays ?? 30} missed days).
            </p>
          </details>
        ) : null}

        {phase === "loading" || phase === "idle" ? (
          <LoadingBlock label="Loading employment status…" size={18} />
        ) : null}

        {ownsPlayerCompany ? (
          <p className={styles.companyNote}>
            You own <b>{data?.playerCompany.companyName}</b>. Run boss tools in{" "}
            <b>Entrepeniour</b>.
          </p>
        ) : null}

        {error ? <p className={styles.error}>{error}</p> : null}

        {showEmployeeDesk && employer?.company ? (
          <EmployeeDesk
            desk={employer}
            balancePoints={balancePoints}
            busy={busyKind === "leave"}
            disabled={busyKind !== null}
            onLeave={() => void onLeaveCompany()}
          />
        ) : null}

        {showGenericJobs && (phase === "ready" || phase === "empty") ? (
          data?.employment.activeJob ? (
            <div className={styles.current}>
              <p className={styles.currentTitle}>Current public employment</p>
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
                  idle="Resign from public job"
                  pending="Resigning…"
                />
              </button>
            </div>
          ) : (
            <p className={styles.unemployed}>
              Public status: <b>Not employed</b>. Select a vacancy below.
            </p>
          )
        ) : null}

        {showGenericJobs ? (
          phase === "loading" || phase === "idle" ? (
            <p className={styles.loading}>Loading listings…</p>
          ) : (
            <div className={styles.tableBlock}>
              <p className={styles.tableScrollHint}>
                Swipe sideways to see every column.
              </p>
              <div
                className={styles.tableScroll}
                tabIndex={0}
                role="region"
                aria-label="Available public vacancies table. Swipe sideways to see every column."
              >
                <table className={styles.table}>
                  <caption>Available public vacancies</caption>
                  <thead>
                    <tr>
                      <th>Position</th>
                      <th>Pay / day</th>
                      <th>Perk</th>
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
                          <td data-label="Position">{job.name}</td>
                          <td data-label="Pay / day">{job.dailySalary}</td>
                          <td data-label="Perk">
                            {job.perkDeferred ? "" : job.perk}
                          </td>
                          <td data-label="Action">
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
              </div>
            </div>
          )
        ) : null}

        {showGenericJobs && phase === "empty" ? (
          <p className={styles.loading}>No public vacancies listed.</p>
        ) : null}

        <section className={styles.playerBoard} aria-label="Player companies">
          <h2 className={styles.h2}>Player companies</h2>
          <p className={styles.boardBlurb}>
            Search by name, then browse best and newest firms. Apply when a
            company has open headcount. The company boss sets your daily pay
            after accepting your application. Boss tools stay in Entrepeniour.
          </p>

          <label className={styles.searchLabel} htmlFor="www-company-search">
            Search companies
          </label>
          <input
            id="www-company-search"
            className={styles.search}
            type="search"
            value={search}
            placeholder="Type a company name…"
            autoComplete="off"
            onChange={(e) => setSearch(e.target.value)}
          />

          {board?.myApplications.length ? (
            <ul className={styles.applyPending}>
              {board.myApplications.map((app) => (
                <li key={app.id}>
                  Pending application at <b>{app.companyName}</b>
                </li>
              ))}
            </ul>
          ) : null}

          {search.trim() ? (
            <CompanyList
              title={`Search results for “${search.trim()}”`}
              companies={board?.searchResults ?? []}
              empty="No companies match that name."
              canApply={Boolean(canApply)}
              busyCompanyId={busyCompanyId}
              disabled={busyKind !== null}
              onApply={onApplyCompany}
            />
          ) : null}

          <CompanyList
            title="Best companies"
            companies={board?.bestCompanies ?? []}
            empty="No player companies ranked yet."
            canApply={Boolean(canApply)}
            busyCompanyId={busyCompanyId}
            disabled={busyKind !== null}
            onApply={onApplyCompany}
          />

          <CompanyList
            title="New companies"
            companies={board?.newCompanies ?? []}
            empty="No newly founded companies yet."
            canApply={Boolean(canApply)}
            busyCompanyId={busyCompanyId}
            disabled={busyKind !== null}
            onApply={onApplyCompany}
          />
        </section>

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

function CompanyList({
  title,
  companies,
  empty,
  canApply,
  busyCompanyId,
  disabled,
  onApply,
}: {
  title: string;
  companies: CompanyBoardListing[];
  empty: string;
  canApply: boolean;
  busyCompanyId: string | null;
  disabled: boolean;
  onApply: (companyId: string) => void;
}) {
  return (
    <div className={styles.rankBlock}>
      <h3 className={styles.h3}>{title}</h3>
      {companies.length === 0 ? (
        <p className={styles.loading}>{empty}</p>
      ) : (
        <ul className={styles.companyList}>
          {companies.map((c) => (
            <li key={c.id} className={styles.companyRow}>
              <div>
                <p className={styles.companyName}>{c.name}</p>
                <p className={styles.companyMeta}>
                  {c.sectorName} · HQ {c.hqNationName}
                  {c.ownerNick ? (
                    <>
                      {" · Boss "}
                      <PlayerName nick={c.ownerNick} />
                    </>
                  ) : null}{" "}
                  · Productivity{" "}
                  {formatMoney(c.productivity)} · Income{" "}
                  {formatMoney(c.dailyIncome)}/day · Open seats {c.openSlots}/
                  {c.employeeCap}
                </p>
                <p className={styles.companyMeta}>
                  Daily pay is set by the company boss after they accept your
                  application.
                </p>
              </div>
              <button
                type="button"
                className={styles.apply}
                disabled={
                  disabled || !canApply || c.openSlots <= 0
                }
                aria-busy={busyCompanyId === c.id}
                onClick={() => onApply(c.id)}
              >
                {c.openSlots <= 0 ? (
                  "Full"
                ) : (
                  <BusyLabel
                    busy={busyCompanyId === c.id}
                    idle="Apply"
                    pending="Applying…"
                  />
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EmployeeDesk({
  desk,
  balancePoints,
  busy,
  disabled,
  onLeave,
}: {
  desk: WorkEmployerDeskResponse;
  balancePoints: ReturnType<typeof balanceSeriesFromLedger>;
  busy: boolean;
  disabled: boolean;
  onLeave: () => void;
}) {
  const company = desk.company!;
  const finance = company.finance;

  return (
    <section className={styles.employeeDesk} aria-label="Employee desk">
      <h2 className={styles.h2}>Your employer: {company.name}</h2>
      <p className={styles.boardBlurb}>{desk.note}</p>

      <dl className={styles.stats}>
        <div>
          <dt>Daily income</dt>
          <dd>{formatMoney(finance.dailyIncome)}</dd>
        </div>
        <div>
          <dt>Daily net</dt>
          <dd>{formatMoney(finance.dailyNet)}</dd>
        </div>
        <div>
          <dt>Workforce</dt>
          <dd>
            {company.employeeCount}/{company.employeeCap}
          </dd>
        </div>
        <div>
          <dt>Overall productivity</dt>
          <dd>{formatMoney(company.productivity)}</dd>
        </div>
      </dl>

      <h3 className={styles.h3}>Nations of operation</h3>
      <ul className={styles.seatList}>
        {company.seats.map((seat) => (
          <li key={seat.id}>
            {seat.nationName}
            {seat.isHq ? " (HQ)" : ""} · nation modifier{" "}
            {formatMod(seat.nationMod)} · seat income{" "}
            {formatMoney(seat.dailyIncome)}/day
          </li>
        ))}
      </ul>

      <h3 className={styles.h3}>Employees &amp; productivity</h3>
      <div className={styles.tableBlock}>
        <p className={styles.tableScrollHint}>
          Swipe sideways to see every column.
        </p>
        <div
          className={styles.tableScroll}
          tabIndex={0}
          role="region"
          aria-label="Employees and productivity table. Swipe sideways to see every column."
        >
          <table className={styles.table}>
            <thead>
              <tr>
                <th>Nick</th>
                <th>Productivity</th>
                <th>Pay / day</th>
                <th>Absence</th>
              </tr>
            </thead>
            <tbody>
              {company.employees.map((e) => (
                <tr key={e.accountId}>
                  <td data-label="Nick">
                    {e.nick ? <PlayerName nick={e.nick} /> : "-"}
                    {e.isFounder ? " (founder)" : ""}
                  </td>
                  <td data-label="Productivity">{e.productivity}</td>
                  <td data-label="Pay / day">{formatMoney(e.dailySalary)}</td>
                  <td data-label="Absence">{e.absenceDays}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className={styles.charts}>
        <div className={styles.chartBlock}>
          <h3 className={styles.h3}>Company cash (period)</h3>
          {balancePoints.length > 0 ? (
            <CashflowChart
              points={balancePoints}
              ariaLabel="Company cash over time"
              seriesLabel="Cash"
              endLabel="End cash"
            />
          ) : (
            <p className={styles.loading}>No cash history yet.</p>
          )}
        </div>
        <div className={styles.chartBlock}>
          <h3 className={styles.h3}>Daily income (period)</h3>
          {desk.incomeSeries.length > 0 ? (
            <CashflowChart
              points={desk.incomeSeries}
              ariaLabel="Company daily income over time"
              seriesLabel="Income"
              endLabel="Last income"
            />
          ) : (
            <p className={styles.loading}>No income settlements yet.</p>
          )}
        </div>
      </div>

      <button
        type="button"
        className={styles.resign}
        disabled={disabled || !desk.canLeave}
        aria-busy={busy}
        onClick={onLeave}
      >
        <BusyLabel busy={busy} idle="Leave company" pending="Leaving…" />
      </button>
    </section>
  );
}

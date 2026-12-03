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
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./WorkWorkWork.module.css";

interface Props {
  onClose: () => void;
}

type WwwView = "home" | "desk";

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function formatMod(mod: number): string {
  return `×${mod.toFixed(2)}`;
}

export function WorkWorkWorkApp({ onClose }: Props) {
  const [view, setView] = useState<WwwView>("home");
  const [data, setData] = useState<WorkStatusResponse | null>(null);
  const [board, setBoard] = useState<WorkCompanyBoardResponse | null>(null);
  const [employer, setEmployer] = useState<WorkEmployerDeskResponse | null>(
    null,
  );
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [deskLoading, setDeskLoading] = useState(false);
  const [busyKind, setBusyKind] = useState<"take" | "quit" | "apply" | "leave" | null>(
    null,
  );
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [busyCompanyId, setBusyCompanyId] = useState<string | null>(null);

  const reloadCore = useCallback(async () => {
    const status = await fetchWorkStatus();
    setData(status);
    return status;
  }, []);

  const reloadBoard = useCallback(async (query: string) => {
    const next = await fetchWorkCompanyBoard(query);
    setBoard(next);
  }, []);

  const reloadDesk = useCallback(async () => {
    const desk = await fetchWorkEmployerDesk();
    setEmployer(desk);
    return desk;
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

  // If employment ends while on the desk page, bounce back to listings.
  useEffect(() => {
    if (view !== "desk") return;
    if (data && data.playerCompany.role !== "employee") {
      setView("home");
      setEmployer(null);
    }
  }, [data, view]);

  async function openEmployeeDesk() {
    if (busyKind) return;
    setError(null);
    setDeskLoading(true);
    setView("desk");
    try {
      const desk = await reloadDesk();
      if (!desk.employed || !desk.company) {
        setView("home");
        setEmployer(null);
        setError("Employee desk is only available while employed.");
      }
    } catch (err) {
      setView("home");
      setError(
        err instanceof Error ? err.message : "Could not open employee desk",
      );
    } finally {
      setDeskLoading(false);
    }
  }

  function backToHome() {
    setView("home");
    setError(null);
  }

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
      setEmployer(null);
      setView("home");
      await Promise.all([reloadCore(), reloadBoard(search)]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not leave");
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

  const balancePoints = useMemo(
    () =>
      employer?.company
        ? balanceSeriesFromLedger(employer.company.finance.recentLedger)
        : [],
    [employer],
  );

  const employedAtPlayerCompany = data?.playerCompany.role === "employee";
  const canApply =
    board &&
    !board.employedAtPlayerCompany &&
    !board.ownsCompany &&
    board.myApplications.length === 0;

  if (view === "desk") {
    return (
      <div className={styles.shell} data-app="workworkwork" role="dialog" aria-modal="true">
        <header className={styles.topbar}>
          <button
            type="button"
            className={styles.homeLink}
            onClick={backToHome}
            aria-label="Back to job listings"
          >
            ← Job listings
          </button>
          <span className={styles.portalId}>Portal ID: WWW-2004-EMP</span>
        </header>

        <div className={styles.banner}>
          <strong>EMPLOYEE DESK</strong>
          <span> - Read-only company briefing (staff portal)</span>
        </div>

        <div className={styles.marquee}>
          Authorized personnel only. Charts print best on continuous-feed paper.
          Do not laminate.
        </div>

        <main className={styles.main}>
          {error ? <p className={styles.error}>{error}</p> : null}

          {deskLoading || !employer?.company ? (
            <LoadingBlock label="Loading employee desk…" size={18} />
          ) : (
            <EmployeeDesk
              desk={employer}
              balancePoints={balancePoints}
              busy={busyKind === "leave"}
              disabled={busyKind !== null}
              onLeave={() => void onLeaveCompany()}
            />
          )}
        </main>
      </div>
    );
  }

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
          One active public job only. Full salary is credited automatically when
          you sign in each UTC day. If you miss a day, you receive{" "}
          {data ? Math.round(data.partialRate * 100) : 30}% at 00:00 UTC
          (max {data?.absenceCapDays ?? 30} absence days). Player-company jobs
          are separate — search and join below.
        </p>

        {employedAtPlayerCompany ? (
          <div className={styles.deskEntry}>
            <p className={styles.deskEntryTitle}>Player-company employment</p>
            <p>
              You work at <b>{data?.playerCompany.companyName ?? "a company"}</b>.
              Charts and productivity live on a separate desk page — not on this
              listings scroll.
            </p>
            <button
              type="button"
              className={styles.deskEntryBtn}
              disabled={busyKind !== null || deskLoading}
              aria-busy={deskLoading}
              onClick={() => void openEmployeeDesk()}
            >
              <BusyLabel
                busy={deskLoading}
                idle="Open employee desk"
                pending="Opening…"
              />
            </button>
          </div>
        ) : null}

        {phase === "loading" || phase === "idle" ? (
          <LoadingBlock label="Loading employment status…" size={18} />
        ) : null}

        {phase === "ready" || phase === "empty" ? (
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
              Public status: <b>UNEMPLOYED</b>. Select a vacancy below.
            </p>
          )
        ) : null}

        {data?.playerCompany.role === "owner" ? (
          <p className={styles.companyNote}>
            You own <b>{data.playerCompany.companyName}</b>. Run boss tools in{" "}
            <b>Entrepeniour</b>.
          </p>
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

        <section className={styles.playerBoard} aria-label="Player companies">
          <h2 className={styles.h2}>Player companies</h2>
          <p className={styles.boardBlurb}>
            Search by name, then browse best and newest firms. Apply when a
            company has open headcount. Boss tools stay in Entrepeniour.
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
                  {c.ownerNick ? ` · Boss ${c.ownerNick}` : ""} · Prod{" "}
                  {formatMoney(c.productivity)} · Income{" "}
                  {formatMoney(c.dailyIncome)}/day · Slots {c.openSlots}/
                  {c.employeeCap}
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
      <h1 className={styles.h1}>Your employer — {company.name}</h1>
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

      <h2 className={styles.h2}>Nations of operation</h2>
      <ul className={styles.seatList}>
        {company.seats.map((seat) => (
          <li key={seat.id}>
            {seat.nationName}
            {seat.isHq ? " (HQ)" : ""} · mod {formatMod(seat.nationMod)} · seat
            income {formatMoney(seat.dailyIncome)}/day · seat prod share on Σ{" "}
            {formatMoney(company.productivity)}
          </li>
        ))}
      </ul>

      <h2 className={styles.h2}>Employees &amp; productivity</h2>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Nick</th>
            <th>Prod</th>
            <th>Pay / day</th>
            <th>Absence</th>
          </tr>
        </thead>
        <tbody>
          {company.employees.map((e) => (
            <tr key={e.accountId}>
              <td>
                {e.nick ?? "—"}
                {e.isFounder ? " (founder)" : ""}
              </td>
              <td>{e.productivity}</td>
              <td>{formatMoney(e.dailySalary)}</td>
              <td>{e.absenceDays}</td>
            </tr>
          ))}
        </tbody>
      </table>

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

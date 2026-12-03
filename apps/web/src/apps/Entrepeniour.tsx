import { useCallback, useEffect, useMemo, useState } from "react";
import {
  balanceSeriesFromLedger,
  MAX_EMPLOYEE_DAILY_SALARY,
  MIN_COMPANY_INVEST,
  MIN_EMPLOYEE_DAILY_SALARY,
  nationModForSector,
  nationSectorAffinity,
  randomEntrepeniourSpelling,
  type EconomyLean,
  type EntrepeniourStatusResponse,
  type IndustrySectorId,
  type PlayerCompanyView,
  type WorldNationId,
} from "@h4ck/shared";
import {
  acceptCompanyApplication,
  applyToCompany,
  fetchEntrepeniour,
  fireCompanyEmployee,
  foundCompany,
  hireCompanyEmployee,
  investInCompany,
  leaveCompany,
  openCompanySeat,
  rejectCompanyApplication,
  setCompanyEmployeeSalary,
} from "../api/client";
import { CashflowChart } from "../components/CashflowChart";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./Entrepeniour.module.css";

interface Props {
  onClose: () => void;
}

type CompanyPage =
  | "overview"
  | "employees"
  | "cashflow"
  | "invest"
  | "seats";

const COMPANY_PAGES: { id: CompanyPage; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "employees", label: "Employees" },
  { id: "cashflow", label: "Cashflow" },
  { id: "invest", label: "Invest" },
  { id: "seats", label: "Seats" },
];

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function formatMod(mod: number): string {
  return `×${mod.toFixed(2)}`;
}

/** Compact HQ bonus for selected product: affinity % and nationMod. */
function formatNationProductBonus(
  nationId: WorldNationId,
  sectorId: IndustrySectorId,
): string {
  const affinity = nationSectorAffinity(nationId, sectorId);
  const mod = nationModForSector(nationId, sectorId, true);
  return `${(affinity * 100).toFixed(0)}% · ${formatMod(mod)}`;
}

/** Map economy lean (-1 to +1) to a spectrum color; no text labels. */
function leanColor(lean: EconomyLean): string {
  switch (lean) {
    case -1:
      return "#1a5f9c";
    case -0.5:
      return "#4a8bb8";
    case 0:
      return "#7a8490";
    case 0.5:
      return "#c47a3a";
    case 1:
      return "#a33d2a";
  }
}

function ledgerKindLabel(kind: string): string {
  if (kind === "income") return "Income";
  if (kind === "salaries") return "Salaries";
  if (kind === "seat_management") return "Seat management";
  if (kind === "invest") return "Investment";
  if (kind === "salary_payout") return "Salary payout";
  return kind;
}

export function EntrepeniourApp({ onClose }: Props) {
  const [brand, setBrand] = useState(() => randomEntrepeniourSpelling());
  const [data, setData] = useState<EntrepeniourStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState<CompanyPage>("overview");

  const [name, setName] = useState("");
  const [nationId, setNationId] = useState<WorldNationId | "">("");
  const [sectorId, setSectorId] = useState<IndustrySectorId | "">("");

  const [salaryDrafts, setSalaryDrafts] = useState<Record<string, string>>({});
  const [investAmount, setInvestAmount] = useState("1000");
  const [seatNationId, setSeatNationId] = useState<WorldNationId | "">("");
  const [hireNick, setHireNick] = useState("");

  const reload = useCallback(async () => {
    const status = await fetchEntrepeniour();
    setData(status);
    if (status.company) {
      const drafts: Record<string, string> = {};
      for (const e of status.company.employees) {
        drafts[e.accountId] = String(e.dailySalary);
      }
      setSalaryDrafts(drafts);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    reload()
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  async function onFound() {
    if (busy || !nationId || !sectorId || !name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await foundCompany({
        name: name.trim(),
        nationId,
        sectorId,
      });
      setPage("overview");
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not found company");
    } finally {
      setBusy(false);
    }
  }

  async function onSaveSalary(accountId: string) {
    if (busy || !data?.canManage) return;
    const raw = salaryDrafts[accountId];
    const dailySalary = Number(raw);
    if (
      !Number.isInteger(dailySalary) ||
      dailySalary < MIN_EMPLOYEE_DAILY_SALARY ||
      dailySalary > MAX_EMPLOYEE_DAILY_SALARY
    ) {
      setError(
        `Salary must be an integer ${MIN_EMPLOYEE_DAILY_SALARY}-${MAX_EMPLOYEE_DAILY_SALARY}`,
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await setCompanyEmployeeSalary({ accountId, dailySalary });
      setData((prev) =>
        prev ? { ...prev, company: res.company, money: prev.money } : prev,
      );
      setSalaryDrafts((prev) => ({
        ...prev,
        [accountId]: String(dailySalary),
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update salary");
    } finally {
      setBusy(false);
    }
  }

  async function onInvest() {
    if (busy || !data?.canManage) return;
    const amount = Number(investAmount);
    if (!Number.isInteger(amount) || amount < MIN_COMPANY_INVEST) {
      setError(`Invest at least ${MIN_COMPANY_INVEST}`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await investInCompany({ amount });
      setData((prev) =>
        prev
          ? {
              ...prev,
              company: res.company,
              money: Math.max(0, prev.money - amount),
            }
          : prev,
      );
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not invest");
    } finally {
      setBusy(false);
    }
  }

  async function onOpenSeat() {
    if (busy || !seatNationId || !data?.canManage) return;
    setBusy(true);
    setError(null);
    try {
      await openCompanySeat({ nationId: seatNationId });
      setSeatNationId("");
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open seat");
    } finally {
      setBusy(false);
    }
  }

  async function onHire() {
    if (busy || !data?.canManage || !hireNick.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await hireCompanyEmployee({ nick: hireNick.trim() });
      setHireNick("");
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not hire");
    } finally {
      setBusy(false);
    }
  }

  async function onFire(accountId: string) {
    if (busy || !data?.canManage) return;
    setBusy(true);
    setError(null);
    try {
      await fireCompanyEmployee({ accountId });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not fire");
    } finally {
      setBusy(false);
    }
  }

  async function onApply(companyId: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await applyToCompany({ companyId });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not apply");
    } finally {
      setBusy(false);
    }
  }

  async function onAcceptApplication(applicationId: string) {
    if (busy || !data?.canManage) return;
    setBusy(true);
    setError(null);
    try {
      await acceptCompanyApplication({ applicationId });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not accept");
    } finally {
      setBusy(false);
    }
  }

  async function onRejectApplication(applicationId: string) {
    if (busy || !data?.canManage) return;
    setBusy(true);
    setError(null);
    try {
      await rejectCompanyApplication({ applicationId });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reject");
    } finally {
      setBusy(false);
    }
  }

  async function onLeave() {
    if (busy || !data?.canLeave) return;
    setBusy(true);
    setError(null);
    try {
      await leaveCompany();
      setPage("overview");
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not leave");
    } finally {
      setBusy(false);
    }
  }

  function goHome() {
    setBrand(randomEntrepeniourSpelling(brand));
    onClose();
  }

  const phase = resolveLoadPhase({
    loading,
    error,
    settled: data !== null,
    isEmpty: false,
  });

  const company = data?.company ?? null;
  const canManage = data?.canManage ?? false;
  const sectors = data?.sectors ?? [];

  const availableSeatNations = useMemo(() => {
    if (!data || !company) return [];
    const taken = new Set(company.seats.map((s) => s.nationId));
    return data.nations.filter((n) => !taken.has(n.id));
  }, [company, data]);

  return (
    <div className={styles.shell} data-app="entrepeniour" role="dialog" aria-modal="true">
      <header className={styles.header}>
        <button
          type="button"
          className={styles.back}
          onClick={goHome}
          aria-label="Back"
          title="Back"
        >
          ←
        </button>
        <div className={styles.brandBlock}>
          <h1 className={styles.brand}>{brand}</h1>
          <p className={styles.tagline}>Incorporate · HQ · Industry</p>
        </div>
      </header>

      <main className={styles.main}>
        {phase === "loading" || phase === "idle" ? (
          <LoadingBlock label="Loading incorporation desk…" size={18} />
        ) : null}

        {error ? <p className={styles.error}>{error}</p> : null}

        {data && !data.installed ? (
          <p className={styles.note}>
            Install {data.brandCanonical} from the Store to found a company.
          </p>
        ) : null}

        {data?.installed && company ? (
          <CompanyDashboard
            company={company}
            data={data}
            canManage={canManage}
            canLeave={data.canLeave}
            page={page}
            onPage={setPage}
            busy={busy}
            salaryDrafts={salaryDrafts}
            investAmount={investAmount}
            seatNationId={seatNationId}
            hireNick={hireNick}
            availableSeatNations={availableSeatNations}
            onSalaryDraft={(accountId, value) =>
              setSalaryDrafts((prev) => ({ ...prev, [accountId]: value }))
            }
            onSaveSalary={(accountId) => void onSaveSalary(accountId)}
            onInvestAmount={setInvestAmount}
            onInvest={() => void onInvest()}
            onSeatNation={setSeatNationId}
            onOpenSeat={() => void onOpenSeat()}
            onHireNick={setHireNick}
            onHire={() => void onHire()}
            onFire={(accountId) => void onFire(accountId)}
            onAcceptApplication={(id) => void onAcceptApplication(id)}
            onRejectApplication={(id) => void onRejectApplication(id)}
            onLeave={() => void onLeave()}
          />
        ) : null}

        {data?.installed && !company ? (
          <section className={styles.found}>
            <p className={styles.kicker}>Join a player company</p>
            <p className={styles.blurb}>
              Apply to a company with open headcount, or found your own below.
              Company pay settles from company cash at 00:00 UTC.
            </p>
            {data.myApplications.length > 0 ? (
              <ul className={styles.applyList}>
                {data.myApplications.map((app) => (
                  <li key={app.id}>
                    <span>
                      Pending at <b>{app.companyName}</b>
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            {data.openCompanies.length === 0 ? (
              <p className={styles.note}>
                No open slots right now. Found a company or check back later.
              </p>
            ) : (
              <ul className={styles.applyList}>
                {data.openCompanies.map((c) => {
                  const pendingHere = data.myApplications.some(
                    (a) => a.companyId === c.id,
                  );
                  return (
                    <li key={c.id}>
                      <div className={styles.applyMeta}>
                        <span className={styles.salaryName}>{c.name}</span>
                        <span>
                          {c.sectorName} · {c.hqNationName}
                        </span>
                        <span>
                          {c.employeeCount}/{c.employeeCap} seats · boss{" "}
                          {c.ownerNick ?? "unknown"}
                        </span>
                      </div>
                      <button
                        type="button"
                        className={styles.smallBtn}
                        disabled={
                          busy || pendingHere || data.myApplications.length > 0
                        }
                        onClick={() => void onApply(c.id)}
                      >
                        {pendingHere ? "Applied" : "Apply"}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            <p className={styles.kicker} style={{ marginTop: 22 }}>
              Found a company
            </p>
            <p className={styles.blurb}>
              {data.foundingCostNow > 0 ? (
                <>
                  Pay <b>{formatMoney(data.foundingCostNow)}</b>
                  {data.accountantDiscount ? " (Accountant discount)" : ""}.{" "}
                </>
              ) : (
                <>Incorporation is free. </>
              )}
              Pick a product sector first, then an HQ nation. Bonuses update per
              product. One company per account in alpha.
            </p>
            <p className={styles.wallet}>
              Wallet: <b>{formatMoney(data.money)}</b>
            </p>

            <label className={styles.field}>
              <span>Company name</span>
              <input
                value={name}
                maxLength={40}
                placeholder="e.g. Northspan Logistics"
                onChange={(e) => setName(e.target.value)}
              />
            </label>

            <label className={styles.field}>
              <span>Product / sector</span>
              <select
                value={sectorId}
                onChange={(e) => {
                  const next = e.target.value as IndustrySectorId | "";
                  setSectorId(next);
                  if (!next) setNationId("");
                }}
              >
                <option value="">Select product…</option>
                {sectors.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>

            <fieldset
              className={styles.nationField}
              disabled={!sectorId}
              aria-disabled={!sectorId}
            >
              <legend>HQ nation</legend>
              {!sectorId ? (
                <p className={styles.nationHint}>
                  Select a product to unlock nations and see affinity bonuses.
                </p>
              ) : null}
              <div
                className={styles.nationList}
                role="listbox"
                aria-label="HQ nation"
                aria-disabled={!sectorId}
                data-locked={!sectorId ? "true" : "false"}
              >
                {data.nations.map((n) => {
                  const selected = nationId === n.id;
                  const locked = !sectorId;
                  return (
                    <button
                      key={n.id}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      aria-disabled={locked}
                      disabled={locked}
                      className={styles.nationOption}
                      data-active={selected ? "true" : "false"}
                      onClick={() => {
                        if (!sectorId) return;
                        setNationId(n.id);
                      }}
                    >
                      <span
                        className={styles.leanSwatch}
                        style={{ background: leanColor(n.economyLean) }}
                        aria-hidden="true"
                      />
                      <span className={styles.nationName}>{n.name}</span>
                      {sectorId ? (
                        <span className={styles.nationMeta}>
                          {formatNationProductBonus(n.id, sectorId)}
                        </span>
                      ) : (
                        <span className={styles.nationMeta}>-</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <button
              type="button"
              className={styles.foundBtn}
              disabled={
                busy ||
                !data.canFound ||
                !name.trim() ||
                !nationId ||
                !sectorId
              }
              aria-busy={busy}
              onClick={() => void onFound()}
            >
              <BusyLabel
                busy={busy}
                idle={
                  data.foundingCostNow > 0
                    ? `Incorporate - ${formatMoney(data.foundingCostNow)}`
                    : "Incorporate - Free"
                }
                pending="Filing…"
              />
            </button>
            {!data.canFound &&
            data.foundingCostNow > 0 &&
            data.money < data.foundingCostNow ? (
              <p className={styles.note}>Need more money in MoneyBank.</p>
            ) : null}
          </section>
        ) : null}
      </main>
    </div>
  );
}

function CompanyDashboard({
  company,
  data,
  canManage,
  canLeave,
  page,
  onPage,
  busy,
  salaryDrafts,
  investAmount,
  seatNationId,
  hireNick,
  availableSeatNations,
  onSalaryDraft,
  onSaveSalary,
  onInvestAmount,
  onInvest,
  onSeatNation,
  onOpenSeat,
  onHireNick,
  onHire,
  onFire,
  onAcceptApplication,
  onRejectApplication,
  onLeave,
}: {
  company: PlayerCompanyView;
  data: EntrepeniourStatusResponse;
  canManage: boolean;
  canLeave: boolean;
  page: CompanyPage;
  onPage: (page: CompanyPage) => void;
  busy: boolean;
  salaryDrafts: Record<string, string>;
  investAmount: string;
  seatNationId: WorldNationId | "";
  hireNick: string;
  availableSeatNations: EntrepeniourStatusResponse["nations"];
  onSalaryDraft: (accountId: string, value: string) => void;
  onSaveSalary: (accountId: string) => void;
  onInvestAmount: (value: string) => void;
  onInvest: () => void;
  onSeatNation: (id: WorldNationId | "") => void;
  onOpenSeat: () => void;
  onHireNick: (value: string) => void;
  onHire: () => void;
  onFire: (accountId: string) => void;
  onAcceptApplication: (applicationId: string) => void;
  onRejectApplication: (applicationId: string) => void;
  onLeave: () => void;
}) {
  const finance = company.finance;
  const branchSeats = company.seats.filter((s) => !s.isHq);
  const balancePoints = useMemo(
    () => balanceSeriesFromLedger(finance.recentLedger),
    [finance.recentLedger],
  );

  return (
    <div className={styles.dashboard}>
      <div className={styles.companyHeader}>
        <p className={styles.kicker}>Your company</p>
        <h2 className={styles.companyName}>{company.name}</h2>
        {!canManage ? (
          <p className={styles.roBanner} role="status">
            Employee view. You can leave anytime; only the owner hires, fires,
            edits pay, invests, or opens seats.
          </p>
        ) : null}
        {canLeave ? (
          <button
            type="button"
            className={styles.dangerBtn}
            disabled={busy}
            onClick={onLeave}
          >
            <BusyLabel busy={busy} idle="Leave company" pending="Leaving…" />
          </button>
        ) : null}
      </div>

      <nav className={styles.tabs} role="tablist" aria-label="Company pages">
        {COMPANY_PAGES.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={page === tab.id}
            data-active={page === tab.id ? "true" : "false"}
            className={styles.tab}
            onClick={() => onPage(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {page === "overview" ? (
        <section className={styles.company} role="tabpanel">
          <dl className={styles.dl}>
            <div>
              <dt>Product</dt>
              <dd>{company.sectorName}</dd>
            </div>
            <div>
              <dt>HQ</dt>
              <dd>
                {company.hqNationName}{" "}
                <span className={styles.modChip}>
                  {formatMod(company.nationMod)}
                </span>
              </dd>
            </div>
            <div>
              <dt>Productivity</dt>
              <dd>{company.productivity.toFixed(2)}</dd>
            </div>
            <div>
              <dt>Headcount</dt>
              <dd>
                {company.employeeCount} / {company.employeeCap}
              </dd>
            </div>
            <div>
              <dt>Company cash</dt>
              <dd>{formatMoney(company.cash)}</dd>
            </div>
            <div>
              <dt>Daily net</dt>
              <dd data-net={finance.dailyNet >= 0 ? "pos" : "neg"}>
                {finance.dailyNet >= 0 ? "+" : "-"}
                {formatMoney(Math.abs(finance.dailyNet))}
              </dd>
            </div>
          </dl>

          <div className={styles.seatsBlock}>
            <p className={styles.kicker}>
              {branchSeats.length > 0 ? "Seats / nations" : "HQ seat"}
            </p>
            <ul className={styles.seatList}>
              {company.seats.map((s) => (
                <li key={s.id}>
                  <span>
                    {s.nationName}
                    {s.isHq ? " (HQ)" : ""}
                  </span>
                  <span className={styles.modChip}>
                    {formatMod(s.nationMod)}
                  </span>
                  <span className={styles.seatCost}>
                    +{formatMoney(s.dailyIncome)} · mgmt{" "}
                    {formatMoney(s.dailyManagementCost)}/day
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className={styles.employees}>
            <p className={styles.kicker}>Workforce snapshot</p>
            <ul>
              {company.employees.map((e) => (
                <li key={e.accountId}>
                  <span>{e.nick ?? "You"}</span>
                  {e.isFounder ? (
                    <span className={styles.badge}>founder</span>
                  ) : null}
                  <span className={styles.prod}>prod {e.productivity}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {page === "employees" ? (
        <section className={styles.panel} role="tabpanel">
          <p className={styles.kicker}>Headcount</p>
          <p className={styles.panelHint}>
            {company.employeeCount}/{company.employeeCap} employees (HQ{" "}
            {data.initialEmployeeCap}, +{data.employeeCapPerExtraSeat} per extra
            seat). Daily pay settles from company cash at midnight UTC.
          </p>

          {canManage ? (
            <>
              <p className={styles.kicker}>Hire by nick</p>
              <p className={styles.panelHint}>
                Target must have UserFaces nick and Entrepeniour installed. One
                company job per player.
              </p>
              <div className={styles.investRow}>
                <input
                  className={styles.salaryInput}
                  value={hireNick}
                  maxLength={24}
                  placeholder="Player nick"
                  onChange={(e) => onHireNick(e.target.value)}
                  aria-label="Nick to hire"
                  disabled={
                    busy || company.employeeCount >= company.employeeCap
                  }
                />
                <button
                  type="button"
                  className={styles.smallBtn}
                  disabled={
                    busy ||
                    !hireNick.trim() ||
                    company.employeeCount >= company.employeeCap
                  }
                  onClick={onHire}
                >
                  Hire
                </button>
              </div>

              {data.incomingApplications.length > 0 ? (
                <>
                  <p className={styles.kicker} style={{ marginTop: 18 }}>
                    Applications
                  </p>
                  <ul className={styles.applyList}>
                    {data.incomingApplications.map((app) => (
                      <li key={app.id}>
                        <span className={styles.salaryName}>
                          {app.applicantNick ?? "Unknown"}
                        </span>
                        <button
                          type="button"
                          className={styles.smallBtn}
                          disabled={busy}
                          onClick={() => onAcceptApplication(app.id)}
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          className={styles.dangerBtn}
                          disabled={busy}
                          onClick={() => onRejectApplication(app.id)}
                        >
                          Reject
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </>
          ) : null}

          <p className={styles.kicker} style={{ marginTop: 18 }}>
            Employee salaries
          </p>
          <p className={styles.panelHint}>
            {canManage ? (
              <>
                Daily pay from company cash. You decide freely, including{" "}
                {MIN_EMPLOYEE_DAILY_SALARY}. Max {MAX_EMPLOYEE_DAILY_SALARY}.
              </>
            ) : (
              <>Daily pay set by the owner (read-only).</>
            )}
          </p>
          <ul className={styles.salaryList}>
            {company.employees.map((e) => (
              <li key={e.accountId}>
                <span className={styles.salaryName}>{e.nick ?? "You"}</span>
                {canManage ? (
                  <>
                    <input
                      className={styles.salaryInput}
                      inputMode="numeric"
                      value={
                        salaryDrafts[e.accountId] ?? String(e.dailySalary)
                      }
                      onChange={(ev) =>
                        onSalaryDraft(e.accountId, ev.target.value)
                      }
                      aria-label={`Daily salary for ${e.nick ?? "you"}`}
                    />
                    <button
                      type="button"
                      className={styles.smallBtn}
                      disabled={busy}
                      onClick={() => onSaveSalary(e.accountId)}
                    >
                      Save
                    </button>
                    {!e.isFounder ? (
                      <button
                        type="button"
                        className={styles.dangerBtn}
                        disabled={busy}
                        onClick={() => onFire(e.accountId)}
                      >
                        Fire
                      </button>
                    ) : null}
                  </>
                ) : (
                  <span className={styles.roValue}>
                    {formatMoney(e.dailySalary)}/day
                  </span>
                )}
              </li>
            ))}
          </ul>

          <p className={styles.kicker} style={{ marginTop: 18 }}>
            Employee stats
          </p>
          <ul className={styles.statsList}>
            {company.employees.map((e) => (
              <li key={e.accountId}>
                <span className={styles.salaryName}>{e.nick ?? "You"}</span>
                <span>prod {e.productivity}</span>
                <span>absence {e.absenceDays}d</span>
                {e.isFounder ? (
                  <span className={styles.badge}>founder</span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {page === "cashflow" ? (
        <section className={styles.panel} role="tabpanel">
          <p className={styles.kicker}>Income &amp; expenses</p>
          <dl className={styles.financeDl}>
            <div>
              <dt>Daily income</dt>
              <dd>+{formatMoney(finance.dailyIncome)}</dd>
            </div>
            <div>
              <dt>Salaries</dt>
              <dd>-{formatMoney(finance.dailySalaries)}</dd>
            </div>
            <div>
              <dt>Seat management</dt>
              <dd>-{formatMoney(finance.dailySeatManagement)}</dd>
            </div>
            <div>
              <dt>Net / day</dt>
              <dd data-net={finance.dailyNet >= 0 ? "pos" : "neg"}>
                {finance.dailyNet >= 0 ? "+" : "-"}
                {formatMoney(Math.abs(finance.dailyNet))}
              </dd>
            </div>
          </dl>

          <div className={styles.chartBlock} aria-label="Company cash over time">
            <p className={styles.chartHint}>
              Company cash balance from the ledger
            </p>
            {balancePoints.length > 0 ? (
              <CashflowChart
                points={balancePoints}
                ariaLabel="Company cash balance over time"
              />
            ) : (
              <p className={styles.panelHint}>
                No ledger history to chart yet. Settles at midnight.
              </p>
            )}
          </div>

          {finance.recentLedger.length > 0 ? (
            <ul className={styles.ledgerList}>
              {finance.recentLedger.slice(0, 12).map((row) => (
                <li key={row.id}>
                  <span>{ledgerKindLabel(row.kind)}</span>
                  <span
                    className={styles.ledgerAmt}
                    data-sign={row.amount >= 0 ? "in" : "out"}
                  >
                    {row.amount >= 0 ? "+" : "-"}
                    {formatMoney(Math.abs(row.amount))}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.panelHint}>
              Settles at midnight. Projected numbers above are
              server-authoritative.
            </p>
          )}
        </section>
      ) : null}

      {page === "invest" ? (
        <section className={styles.panel} role="tabpanel">
          <p className={styles.kicker}>Invest</p>
          {canManage ? (
            <>
              <p className={styles.panelHint}>
                Move money from your wallet into company cash. Wallet:{" "}
                <b>{formatMoney(data.money)}</b>
              </p>
              <div className={styles.investRow}>
                <input
                  className={styles.salaryInput}
                  inputMode="numeric"
                  value={investAmount}
                  onChange={(e) => onInvestAmount(e.target.value)}
                  aria-label="Invest amount"
                />
                <button
                  type="button"
                  className={styles.foundBtn}
                  disabled={busy}
                  onClick={onInvest}
                >
                  <BusyLabel
                    busy={busy}
                    idle="Invest"
                    pending="Transferring…"
                  />
                </button>
              </div>
            </>
          ) : (
            <p className={styles.panelHint}>
              Only the company owner can invest wallet funds into company cash.
              Current company cash: <b>{formatMoney(company.cash)}</b>.
            </p>
          )}
        </section>
      ) : null}

      {page === "seats" ? (
        <section className={styles.panel} role="tabpanel">
          <p className={styles.kicker}>Seats</p>
          <ul className={styles.seatList}>
            {company.seats.map((s) => (
              <li key={s.id}>
                <span>
                  {s.nationName}
                  {s.isHq ? " (HQ)" : ""}
                </span>
                <span className={styles.modChip}>
                  {formatMod(s.nationMod)}
                </span>
                <span className={styles.seatCost}>
                  +{formatMoney(s.dailyIncome)} · mgmt{" "}
                  {formatMoney(s.dailyManagementCost)}/day
                </span>
              </li>
            ))}
          </ul>
          <p className={styles.panelHint}>
            No seat limit. Each seat costs{" "}
            {formatMoney(data.seatDailyManagementCost)}/day management and adds
            its own income (floor(1000 × prod^1.6 × mod)). Headcount cap: HQ{" "}
            {data.initialEmployeeCap}, +{data.employeeCapPerExtraSeat} per
            extra seat.
            {canManage ? (
              <>
                {" "}
                Open cost: {formatMoney(data.seatOpenCostNow)}
                {data.accountantDiscount ? " (Accountant discount)" : ""}.
              </>
            ) : null}
          </p>
          {canManage ? (
            availableSeatNations.length === 0 ? (
              <p className={styles.note}>All nations already have a seat.</p>
            ) : (
              <div className={styles.investRow}>
                <select
                  className={styles.seatSelect}
                  value={seatNationId}
                  onChange={(e) =>
                    onSeatNation(e.target.value as WorldNationId | "")
                  }
                >
                  <option value="">Select nation…</option>
                  {availableSeatNations.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name} ·{" "}
                      {formatMod(
                        nationModForSector(n.id, company.sectorId, false),
                      )}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={styles.smallBtn}
                  disabled={busy || !seatNationId}
                  onClick={onOpenSeat}
                >
                  Open seat
                </button>
              </div>
            )
          ) : (
            <p className={styles.panelHint}>
              Only the company owner can open new seats.
            </p>
          )}
        </section>
      ) : null}
    </div>
  );
}

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  balanceSeriesFromLedger,
  HQ_MOVE_COST,
  MAX_EMPLOYEE_DAILY_SALARY,
  MIN_COMPANY_INVEST,
  MIN_EMPLOYEE_DAILY_SALARY,
  SEAT_OPEN_BASE_COST,
  SEAT_OPEN_COST_MULTIPLIER,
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
  closeCompanySeat,
  fetchEntrepeniour,
  fireCompanyEmployee,
  foundCompany,
  goPublicCompany,
  investInCompany,
  moveCompanyHq,
  openCompanySeat,
  payCompanyManualDividend,
  rejectCompanyApplication,
  setCompanyEmployeeSalary,
  setCompanyStockDividend,
} from "../api/client";
import type { StockDividendFrequency } from "@h4ck/shared";
import { CashflowChart } from "../components/CashflowChart";
import { PlayerName } from "../components/PlayerName";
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
  | "seats"
  | "stock";

const COMPANY_PAGES: { id: CompanyPage; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "employees", label: "Employees" },
  { id: "cashflow", label: "Cashflow" },
  { id: "invest", label: "Invest" },
  { id: "seats", label: "Seats" },
  { id: "stock", label: "Stock" },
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
  if (kind === "debt_settlement") return "Debt settlement";
  if (kind === "company_close") return "Company close";
  if (kind === "ipo_proceeds") return "Stock sale proceeds";
  if (kind === "stock_buyback") return "Stock buyback (reserve)";
  if (kind === "stock_buyback_reserve_lock") return "Buyback reserve lock";
  if (kind === "stock_buyback_reserve_release") return "Buyback reserve release";
  if (kind === "stock_dividend") return "Stock dividend";
  if (kind === "stock_delist") return "Stock delist";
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
  const [divPerShare, setDivPerShare] = useState("0");
  const [divFrequency, setDivFrequency] =
    useState<StockDividendFrequency>("weekly");
  const [manualDiv, setManualDiv] = useState("1");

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
    setDivPerShare(String(status.stockListing.dividendPerShare));
    setDivFrequency(status.stockListing.dividendFrequency);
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

  async function onSaveAllSalaries() {
    if (busy || !data?.canManage || !data.company) return;
    const employees = data.company.employees;
    const updates: { accountId: string; dailySalary: number }[] = [];
    for (const e of employees) {
      const raw = salaryDrafts[e.accountId] ?? String(e.dailySalary);
      const dailySalary = Number(raw);
      if (
        !Number.isInteger(dailySalary) ||
        dailySalary < MIN_EMPLOYEE_DAILY_SALARY
      ) {
        setError(
          `Salary must be an integer ≥ ${MIN_EMPLOYEE_DAILY_SALARY}`,
        );
        return;
      }
      if (dailySalary > MAX_EMPLOYEE_DAILY_SALARY) {
        setError(
          `Daily salary exceeds the technical money limit (${MAX_EMPLOYEE_DAILY_SALARY.toLocaleString("en-US")}).`,
        );
        return;
      }
      if (dailySalary !== e.dailySalary) {
        updates.push({ accountId: e.accountId, dailySalary });
      }
    }
    if (updates.length === 0) {
      setError(null);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      let company = data.company;
      for (const update of updates) {
        const res = await setCompanyEmployeeSalary(update);
        company = res.company;
      }
      setData((prev) =>
        prev ? { ...prev, company, money: prev.money } : prev,
      );
      const drafts: Record<string, string> = {};
      for (const e of company.employees) {
        drafts[e.accountId] = String(e.dailySalary);
      }
      setSalaryDrafts(drafts);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update salary");
      await reload();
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

  async function onCloseSeat(seatId: string) {
    if (busy || !data?.canManage) return;
    setBusy(true);
    setError(null);
    try {
      await closeCompanySeat({ seatId });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not close seat");
    } finally {
      setBusy(false);
    }
  }

  async function onMoveHq(seatId: string) {
    if (busy || !data?.canManage) return;
    setBusy(true);
    setError(null);
    try {
      await moveCompanyHq({ seatId });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not move HQ");
    } finally {
      setBusy(false);
    }
  }

  async function onGoPublic() {
    if (busy || !data?.canManage) return;
    setBusy(true);
    setError(null);
    try {
      await goPublicCompany();
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not go public");
    } finally {
      setBusy(false);
    }
  }

  async function onSaveDividend() {
    if (busy || !data?.canManage) return;
    const perShare = Number(divPerShare);
    if (!Number.isInteger(perShare) || perShare < 0) {
      setError("Dividend per share must be an integer ≥ 0");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await setCompanyStockDividend({ perShare, frequency: divFrequency });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update dividend");
    } finally {
      setBusy(false);
    }
  }

  async function onManualDividend() {
    if (busy || !data?.canManage) return;
    const perShare = Number(manualDiv);
    if (!Number.isInteger(perShare) || perShare < 1) {
      setError("Manual dividend must be an integer ≥ 1");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await payCompanyManualDividend({ perShare });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not pay dividend");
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
          <p className={styles.tagline}>
            Found your company and manage your team.
          </p>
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

        {data?.installed && company && canManage ? (
          <CompanyDashboard
            company={company}
            data={data}
            canManage={canManage}
            page={page}
            onPage={setPage}
            busy={busy}
            salaryDrafts={salaryDrafts}
            investAmount={investAmount}
            seatNationId={seatNationId}
            availableSeatNations={availableSeatNations}
            onSalaryDraft={(accountId, value) =>
              setSalaryDrafts((prev) => ({ ...prev, [accountId]: value }))
            }
            onSaveAllSalaries={() => void onSaveAllSalaries()}
            onInvestAmount={setInvestAmount}
            onInvest={() => void onInvest()}
            onSeatNation={setSeatNationId}
            onOpenSeat={() => void onOpenSeat()}
            onCloseSeat={(seatId) => void onCloseSeat(seatId)}
            onMoveHq={(seatId) => void onMoveHq(seatId)}
            onFire={(accountId) => void onFire(accountId)}
            onAcceptApplication={(id) => void onAcceptApplication(id)}
            onRejectApplication={(id) => void onRejectApplication(id)}
            divPerShare={divPerShare}
            onDivPerShare={setDivPerShare}
            divFrequency={divFrequency}
            onDivFrequency={setDivFrequency}
            manualDiv={manualDiv}
            onManualDiv={setManualDiv}
            onGoPublic={() => void onGoPublic()}
            onSaveDividend={() => void onSaveDividend()}
            onManualDividend={() => void onManualDividend()}
          />
        ) : null}

        {data?.installed && data.employedElsewhere ? (
          <section className={styles.found}>
            <p className={styles.kicker}>Employee of a player company</p>
            <p className={styles.blurb}>
              You work at <b>{data.employerName ?? "a player company"}</b>. Open{" "}
              <b>WorkWorkWork</b> for your employee desk (charts, productivity,
              leave). {data.brandCanonical} is only for founding and running
              your own company.
            </p>
          </section>
        ) : null}

        {data?.installed && !company && !data.employedElsewhere ? (
          <section className={styles.found}>
            <p className={styles.kicker}>Found a company</p>
            <p className={styles.blurb}>
              {data.foundingCostNow > 0 ? (
                <>
                  Pay <b>{formatMoney(data.foundingCostNow)}</b>
                  {data.accountantDiscount ? " (Accountant job perk)" : ""}.{" "}
                </>
              ) : (
                <>Founding is free. </>
              )}
              Pick a product first, then a home nation. One company per account
              for now. To join someone else&apos;s company, use WorkWorkWork.
            </p>
            <p className={styles.wallet}>
              Money: <b>{formatMoney(data.money)}</b>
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
                    ? `Found company - ${formatMoney(data.foundingCostNow)}`
                    : "Found company - Free"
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
  page,
  onPage,
  busy,
  salaryDrafts,
  investAmount,
  seatNationId,
  availableSeatNations,
  onSalaryDraft,
  onSaveAllSalaries,
  onInvestAmount,
  onInvest,
  onSeatNation,
  onOpenSeat,
  onCloseSeat,
  onMoveHq,
  onFire,
  onAcceptApplication,
  onRejectApplication,
  divPerShare,
  onDivPerShare,
  divFrequency,
  onDivFrequency,
  manualDiv,
  onManualDiv,
  onGoPublic,
  onSaveDividend,
  onManualDividend,
}: {
  company: PlayerCompanyView;
  data: EntrepeniourStatusResponse;
  canManage: boolean;
  page: CompanyPage;
  onPage: (page: CompanyPage) => void;
  busy: boolean;
  salaryDrafts: Record<string, string>;
  investAmount: string;
  seatNationId: WorldNationId | "";
  availableSeatNations: EntrepeniourStatusResponse["nations"];
  onSalaryDraft: (accountId: string, value: string) => void;
  onSaveAllSalaries: () => void;
  onInvestAmount: (value: string) => void;
  onInvest: () => void;
  onSeatNation: (id: WorldNationId | "") => void;
  onOpenSeat: () => void;
  onCloseSeat: (seatId: string) => void;
  onMoveHq: (seatId: string) => void;
  onFire: (accountId: string) => void;
  onAcceptApplication: (applicationId: string) => void;
  onRejectApplication: (applicationId: string) => void;
  divPerShare: string;
  onDivPerShare: (value: string) => void;
  divFrequency: StockDividendFrequency;
  onDivFrequency: (value: StockDividendFrequency) => void;
  manualDiv: string;
  onManualDiv: (value: string) => void;
  onGoPublic: () => void;
  onSaveDividend: () => void;
  onManualDividend: () => void;
}) {
  const finance = company.finance;
  const branchSeats = company.seats.filter((s) => !s.isHq);
  const balancePoints = useMemo(
    () => balanceSeriesFromLedger(finance.recentLedger),
    [finance.recentLedger],
  );
  const negative = company.negativeCash;

  return (
    <div className={styles.dashboard}>
      <div className={styles.companyHeader}>
        <p className={styles.kicker}>Your company</p>
        <h2 className={styles.companyName}>{company.name}</h2>
        <p className={styles.roBanner} role="status">
          Boss desk. Accept applicants, fire, edit pay, invest, and open seats
          here. Employees use WorkWorkWork for their read-only desk.
        </p>
        {negative ? (
          <p className={styles.redBanner} role="alert">
            Company cash is negative ({formatMoney(company.cash)}). Day{" "}
            {negative.daysNegative} in the red. Automatic close in{" "}
            {negative.daysUntilClose} game day
            {negative.daysUntilClose === 1 ? "" : "s"} unless cash returns to
            zero or above.
          </p>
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
            {company.finance.stockBuybackReserve > 0 ? (
              <div>
                <dt>Buyback reserve</dt>
                <dd>
                  {formatMoney(company.finance.stockBuybackReserve)}
                  <span className={styles.panelHint}>
                    {" "}
                    (locked: bank buybacks only)
                  </span>
                </dd>
              </div>
            ) : null}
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
                    +{formatMoney(s.dailyIncome)} · management{" "}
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
                  <span className={styles.employeeSnapName}>
                    {e.nick ? <PlayerName nick={e.nick} /> : "You"}
                    {e.isFounder ? (
                      <span className={styles.badge}>founder</span>
                    ) : null}
                  </span>
                  <span className={styles.prod}>
                    productivity {e.productivity} · absence {e.absenceDays}d ·{" "}
                    {formatMoney(e.dailySalary)}/day
                  </span>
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
            seat). Daily pay settles from company cash at midnight.
          </p>

          {canManage ? (
            <>
              <p className={styles.kicker}>Applications</p>
              <p className={styles.panelHint}>
                Players apply from WorkWorkWork. You can only accept or reject
                applicants (no hire by nick). One company job per player.
              </p>
              {data.incomingApplications.length > 0 ? (
                <ul className={styles.applyList}>
                  {data.incomingApplications.map((app) => (
                    <li key={app.id}>
                      <span className={styles.salaryName}>
                        {app.applicantNick ? (
                          <PlayerName nick={app.applicantNick} />
                        ) : (
                          "Unknown"
                        )}
                      </span>
                      <div className={styles.applyActions}>
                        <button
                          type="button"
                          className={styles.smallBtn}
                          disabled={
                            busy || company.employeeCount >= company.employeeCap
                          }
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
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={styles.panelHint}>No pending applications.</p>
              )}
            </>
          ) : null}

          <p className={styles.kicker} style={{ marginTop: 18 }}>
            Workforce
          </p>
          <p className={styles.panelHint}>
            {canManage ? (
              <>
                Productivity, absence, and pay match the WorkWorkWork employee
                desk. Edit pay, then tap Save all salaries once. Floor{" "}
                {MIN_EMPLOYEE_DAILY_SALARY}. Midnight pays the full payroll or
                nobody.
              </>
            ) : (
              <>
                Productivity, absence, and daily pay (read-only).
              </>
            )}
          </p>
          <ul className={styles.employeeCards}>
            {company.employees.map((e) => (
              <li key={e.accountId} className={styles.employeeCard}>
                <div className={styles.employeeCardHead}>
                  <span className={styles.salaryName}>
                    {e.nick ? <PlayerName nick={e.nick} /> : "You"}
                  </span>
                  {e.isFounder ? (
                    <span className={styles.badge}>founder</span>
                  ) : null}
                </div>
                <dl className={styles.employeeStats}>
                  <div>
                    <dt>Productivity</dt>
                    <dd>{e.productivity}</dd>
                  </div>
                  <div>
                    <dt>Absence</dt>
                    <dd>{e.absenceDays}d</dd>
                  </div>
                  <div>
                    <dt>Pay / day</dt>
                    <dd>
                      {canManage ? (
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
                      ) : (
                        formatMoney(e.dailySalary)
                      )}
                    </dd>
                  </div>
                </dl>
                {canManage && !e.isFounder ? (
                  <div className={styles.employeeCardActions}>
                    <button
                      type="button"
                      className={styles.dangerBtn}
                      disabled={busy}
                      onClick={() => onFire(e.accountId)}
                    >
                      Fire
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
          {canManage ? (
            <div className={styles.saveBar}>
              <button
                type="button"
                className={styles.foundBtn}
                disabled={busy}
                onClick={onSaveAllSalaries}
              >
                <BusyLabel
                  busy={busy}
                  idle="Save all salaries"
                  pending="Saving…"
                />
              </button>
            </div>
          ) : null}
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
            {company.sabotage ? (
              <div>
                <dt>Sabotage</dt>
                <dd>
                  {company.sabotage.activeCount} active · ×
                  {company.sabotage.incomeMult}
                  {company.sabotage.expiresAt
                    ? ` · until ${new Date(company.sabotage.expiresAt).toLocaleString("en-US", {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}`
                    : ""}
                </dd>
              </div>
            ) : null}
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
              Settles at midnight. Projected numbers above come from your live
              company books.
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
                Move money from your account into company cash. Money:{" "}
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
                  +{formatMoney(s.dailyIncome)} · management{" "}
                  {formatMoney(s.dailyManagementCost)}/day
                </span>
                {canManage && !s.isHq ? (
                  <span className={styles.seatActions}>
                    <button
                      type="button"
                      className={styles.smallBtn}
                      disabled={busy || !data.canAffordHqMove}
                      onClick={() => onMoveHq(s.id)}
                    >
                      Make HQ
                    </button>
                    <button
                      type="button"
                      className={styles.smallBtn}
                      disabled={busy}
                      onClick={() => onCloseSeat(s.id)}
                    >
                      Close seat
                    </button>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          <p className={styles.panelHint}>
            Open seats in any nation to earn there. Each seat has a daily
            management cost and its own income. To close the HQ seat, move HQ
            to another seat first.
          </p>
          <details className={styles.panelDetails}>
            <summary>Details</summary>
            <p className={styles.panelHint}>
              {`Management ${formatMoney(data.seatDailyManagementCost)}/day per seat. Headcount: home nation ${data.initialEmployeeCap}, +${data.employeeCapPerExtraSeat} per extra seat. First seat open costs ${formatMoney(SEAT_OPEN_BASE_COST)}, then ×${SEAT_OPEN_COST_MULTIPLIER} each. Closing a seat does not lower the next open price. Moving HQ costs ${formatMoney(HQ_MOVE_COST)}.`}
            </p>
          </details>
          {canManage ? (
            <>
              <p className={styles.panelHint}>
                Move HQ price: <b>{formatMoney(data.hqMoveCostNow)}</b>
                {data.accountantDiscount ? " (Accountant discount)" : ""}.{" "}
                {data.canAffordHqMove
                  ? "Ready to move HQ."
                  : "Not enough money to move HQ."}
              </p>
              {availableSeatNations.length === 0 ? (
                <p className={styles.note}>All nations already have a seat.</p>
              ) : (
                <>
                  <p className={styles.panelHint}>
                    Next seat price:{" "}
                    <b>{formatMoney(data.seatOpenCostNow)}</b>
                    {data.accountantDiscount ? " (Accountant discount)" : ""}.
                    Money: {formatMoney(data.money)}.{" "}
                    {data.canAffordNextSeat
                      ? "Ready to open."
                      : "Not enough money."}
                  </p>
                  <div className={styles.investRow}>
                    <select
                      className={styles.seatSelect}
                      value={seatNationId}
                      onChange={(e) =>
                        onSeatNation(e.target.value as WorldNationId | "")
                      }
                      aria-label="Nation for new seat"
                    >
                      <option value="">Select nation…</option>
                      {availableSeatNations.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.name} ·{" "}
                          {formatMod(
                            nationModForSector(n.id, company.sectorId, false),
                          )}{" "}
                          · {formatMoney(data.seatOpenCostNow)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className={styles.smallBtn}
                      disabled={
                        busy || !seatNationId || !data.canAffordNextSeat
                      }
                      onClick={onOpenSeat}
                    >
                      Open seat
                    </button>
                  </div>
                </>
              )}
            </>
          ) : (
            <p className={styles.panelHint}>
              Only the company owner can open, close, or move seats.
            </p>
          )}
        </section>
      ) : null}

      {page === "stock" ? (
        <section className={styles.panel} role="tabpanel">
          <p className={styles.kicker}>Stock&Tonic</p>
          {!canManage ? (
            <p className={styles.panelHint}>
              Only the company owner can list the company and set dividends.
            </p>
          ) : !data.stockListing.listed ? (
            <>
              <p className={styles.panelHint}>
                Requirements: company cash ≥{" "}
                {formatMoney(data.stockListing.requirements.minCash)} and age ≥{" "}
                {data.stockListing.requirements.minAgeDays} game days. Now: cash{" "}
                {formatMoney(data.stockListing.requirements.companyCash)}, age{" "}
                {data.stockListing.requirements.companyAgeDays} days.
              </p>
              {data.stockListing.blockedReason ? (
                <p className={styles.panelHint}>
                  {data.stockListing.blockedReason}
                </p>
              ) : null}
              <button
                type="button"
                className={styles.foundBtn}
                disabled={busy || !data.stockListing.canGoPublic}
                onClick={onGoPublic}
              >
                <BusyLabel
                  busy={busy}
                  idle="Go public"
                  pending="Listing…"
                />
              </button>
            </>
          ) : (
            <>
              <p className={styles.panelHint}>
                Listed at price{" "}
                <b>
                  {formatMoney(data.stockListing.listing?.price ?? 0)}
                </b>
                . Bank inventory{" "}
                {formatMoney(data.stockListing.listing?.bankInventory ?? 0)}.
                Founder sell unlock{" "}
                {data.stockListing.listing?.founderSellUnlockedGameDay}.
              </p>
              <p className={styles.panelHint}>
                Automatic dividend (locked ≥ 30 game days after each change).
                {data.stockListing.dividendValueLockedUntilGameDay
                  ? ` Locked until ${data.stockListing.dividendValueLockedUntilGameDay}.`
                  : ""}
              </p>
              <div className={styles.investRow}>
                <input
                  className={styles.salaryInput}
                  inputMode="numeric"
                  value={divPerShare}
                  onChange={(e) => onDivPerShare(e.target.value)}
                  aria-label="Dividend per share"
                  disabled={!data.stockListing.canChangeDividend}
                />
                <select
                  className={styles.seatSelect}
                  value={divFrequency}
                  onChange={(e) =>
                    onDivFrequency(e.target.value as StockDividendFrequency)
                  }
                  disabled={!data.stockListing.canChangeDividend}
                  aria-label="Dividend frequency"
                >
                  <option value="daily">Every day</option>
                  <option value="weekly">Every week</option>
                  <option value="biweekly">Every 2 weeks</option>
                  <option value="monthly">Every month</option>
                </select>
                <button
                  type="button"
                  className={styles.smallBtn}
                  disabled={busy || !data.stockListing.canChangeDividend}
                  onClick={onSaveDividend}
                >
                  Save
                </button>
              </div>
              <p className={styles.panelHint}>
                Extra manual dividend (not locked). Paid only if company cash
                covers the full amount.
              </p>
              <div className={styles.investRow}>
                <input
                  className={styles.salaryInput}
                  inputMode="numeric"
                  value={manualDiv}
                  onChange={(e) => onManualDiv(e.target.value)}
                  aria-label="Manual dividend per share"
                />
                <button
                  type="button"
                  className={styles.smallBtn}
                  disabled={busy}
                  onClick={onManualDividend}
                >
                  Pay now
                </button>
              </div>
            </>
          )}
        </section>
      ) : null}
    </div>
  );
}

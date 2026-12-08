/**
 * Smoke: Entrepeniour founding + Your company dashboard + GlobalNews23.
 */
import "dotenv/config";
import {
  balanceSeriesFromLedger,
  COMPANY_FOUNDING_COST,
  COMPANY_INCOME_PER_PROD,
  EMPLOYEE_PROD_BASE_CAP,
  ENTREPENIOUR_PRICE,
  GLOBALNEWS23_PRICE,
  INITIAL_EMPLOYEE_CAP,
  SEAT_OPEN_BASE_COST,
  HQ_MOVE_COST,
  applyEmployeeMissedDays,
  applyEmployeeProductivityDay,
  SEAT_DAILY_MANAGEMENT_COST,
  companyDailyGrossIncomeFromSeats,
  companyProductivityForHq,
  employeeCapForSeatCount,
  nationModForSector,
  nationSectorAffinity,
  nextSeatOpenCost,
  seatDailyGrossIncome,
  sumEmployeeProductivity,
  WORLD_NATION_IDS,
  INDUSTRY_SECTOR_IDS,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import {
  acceptApplication,
  applyToCompany,
  closeCompanySeat,
  fireEmployee,
  foundCompany,
  getEntrepeniourStatus,
  getWorkCompanyBoard,
  getWorkEmployerDesk,
  investInCompany,
  leaveCompany,
  moveCompanyHq,
  openCompanySeat,
  rejectApplication,
  setEmployeeSalary,
  tickEmployeeProductivityOnLogin,
  runMidnightCompanyFinance,
} from "../economy/entrepeniour.js";
import { getGlobalNews23Status } from "../economy/globalnews23.js";
import { applyCompanyCashDelta } from "../economy/entrepeniourCash.js";
import { takeJob } from "../economy/salary.js";
import { installStoreApp } from "../economy/store.js";
import { listNotifications } from "../notifications/service.js";
import { getGlobalClock } from "../clock.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function main() {
  // Pure formula checks
  let p = 1;
  p = applyEmployeeProductivityDay(p, true);
  assert(p === 13, `login +12 from 1 → 13 (got ${p})`);
  p = 95;
  p = applyEmployeeProductivityDay(p, true);
  assert(p === EMPLOYEE_PROD_BASE_CAP, "login caps at 100");
  p = applyEmployeeProductivityDay(100, true);
  assert(p === 101, "overdrive +1 from 100");
  p = applyEmployeeProductivityDay(105, false);
  assert(p === 100, "first miss from overdrive → 100");
  p = applyEmployeeMissedDays(100, 2);
  assert(p === 90, "two misses under 100 → −5 each");
  assert(COMPANY_FOUNDING_COST === 0, "founding is free");
  assert(ENTREPENIOUR_PRICE === 100_000, "Entrepeniour Store unlock 100k");
  assert(GLOBALNEWS23_PRICE === 0, "GlobalNews23 Store unlock free");
  assert(WORLD_NATION_IDS.length === 23, "23 nations");
  assert(INDUSTRY_SECTOR_IDS.length === 20, "20 sectors");

  const affRight = nationSectorAffinity("golia", "defense");
  const affLeft = nationSectorAffinity("golia", "software");
  assert(affRight > affLeft, "Golia prefers right sectors");
  const hqMod = nationModForSector("golia", "defense", true);
  assert(
    Math.abs(hqMod - affRight * 1.5) < 1e-9,
    "HQ nationMod = affinity × 1.5",
  );
  const prod = companyProductivityForHq([100], "golia", "defense");
  assert(
    Math.abs(prod - 100 * hqMod) < 1e-6,
    "HQ modulated prod = sum × nationMod (single emp)",
  );
  const rawSum = sumEmployeeProductivity([40, 60]);
  assert(rawSum === 100, "workforce prod = SUM of employees (not average)");
  const branchMod = nationModForSector("domo", "defense", false);
  const multiIncome = companyDailyGrossIncomeFromSeats(rawSum, [
    hqMod,
    branchMod,
  ]);
  assert(
    multiIncome ===
      seatDailyGrossIncome(rawSum, hqMod) +
        seatDailyGrossIncome(rawSum, branchMod),
    "multinaz income = sum of per-seat incomes",
  );
  assert(
    seatDailyGrossIncome(rawSum, hqMod) ===
      Math.floor(
        COMPANY_INCOME_PER_PROD * Math.pow(rawSum, 1.3) * hqMod,
      ),
    "seat income = floor(260 × seatProdSum^1.30 × seatMod)",
  );
  assert(COMPANY_INCOME_PER_PROD === 260, "income per prod 260");
  assert(SEAT_DAILY_MANAGEMENT_COST === 10_000, "seat mgmt 10k/day");
  assert(SEAT_OPEN_BASE_COST === 10_000_000, "first extra seat 10M");
  assert(nextSeatOpenCost(1) === 10_000_000, "next seat from HQ = 10M");
  assert(nextSeatOpenCost(2) === 30_000_000, "second extra = 30M");
  assert(nextSeatOpenCost(3) === 90_000_000, "third extra = 90M");
  assert(nextSeatOpenCost(4) === 270_000_000, "fourth extra = 270M");
  assert(employeeCapForSeatCount(1) === INITIAL_EMPLOYEE_CAP, "cap HQ = 10");
  assert(
    employeeCapForSeatCount(2) === INITIAL_EMPLOYEE_CAP + 5,
    "locked +5/seat",
  );

  const email = `smoke-entre-${Date.now()}@example.com`;
  const passwordHash = await hashPassword("smoketest-password");
  const { rows: accounts } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash)
     VALUES ($1, $2)
     RETURNING id`,
    [email, passwordHash],
  );
  const accountId = accounts[0]!.id;
  await pool.query(`INSERT INTO player_state (account_id, money) VALUES ($1, $2)`, [
    accountId,
    ENTREPENIOUR_PRICE + SEAT_OPEN_BASE_COST + 50_000,
  ]);
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0)`,
    [accountId],
  );

  {
    const paid = await installStoreApp(accountId, "entrepeniour");
    assert(paid.paid === ENTREPENIOUR_PRICE, "Entrepeniour unlock 100k");
  }

  {
    const status = await getEntrepeniourStatus(accountId);
    assert(status.installed, "Entrepeniour installed");
    assert(status.company === null, "no company yet");
    assert(status.canFound, "can found for free once unlocked");
    assert(status.foundingCostNow === 0, "founding cost now 0");
    assert(status.nations.length === 23, "nations listed");
    assert(status.sectors.length === 20, "sectors listed");
    assert(
      status.money === SEAT_OPEN_BASE_COST + 50_000,
      "unlocks drained wallet; seat/invest buffer remains",
    );
    assert(status.seatOpenCostNow === SEAT_OPEN_BASE_COST, "next seat list 10M");
    assert(status.canAffordNextSeat, "can afford first extra seat");
    assert(status.initialEmployeeCap === INITIAL_EMPLOYEE_CAP, "cap 10");
  }

  {
    const before = await getGlobalNews23Status(accountId);
    assert(!before.installed, "GlobalNews23 not preinstalled");
    const paid = await installStoreApp(accountId, "globalnews23");
    assert(paid.paid === 0, "GlobalNews23 free Get");
    const news = await getGlobalNews23Status(accountId);
    assert(news.installed, "GlobalNews23 installed after free Get");
    assert(news.nations.length === 23, "news nations");
    assert(news.headlines.length > 20, "headlines seeded");
    assert(news.brand === "GlobalNews23", "brand rename");
  }

  const company = await foundCompany(accountId, {
    name: "SmokeForge Arms",
    nationId: "golia",
    sectorId: "defense",
  });
  assert(company.hqNationId === "golia", "HQ golia");
  assert(company.sectorId === "defense", "sector defense");
  assert(company.employees.length === 1, "founder employee");
  assert(company.employees[0]!.productivity === 1, "start prod 1");
  assert(company.seats.length === 1, "HQ seat created");
  assert(company.seats[0]!.isHq, "first seat is HQ");
  assert(company.employeeCap === INITIAL_EMPLOYEE_CAP, "cap 10 at founding");
  assert(company.finance.dailyIncome >= 0, "finance block present");
  assert(
    company.finance.dailyIncome ===
      seatDailyGrossIncome(company.productivity, company.nationMod),
    "HQ-only income = floor(260 × prod^1.30 × HQ mod)",
  );
  assert(
    company.finance.dailySeatManagement === SEAT_DAILY_MANAGEMENT_COST,
    "HQ seat mgmt 10k",
  );
  assert(
    company.seats[0]!.dailyIncome === company.finance.dailyIncome,
    "seat dailyIncome matches finance",
  );

  {
    const { rows } = await pool.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1`,
      [accountId],
    );
    assert(
      Number(rows[0]!.money) === SEAT_OPEN_BASE_COST + 50_000,
      "founding free — wallet unchanged",
    );
  }

  {
    const zeroPay = await setEmployeeSalary(accountId, accountId, 0);
    assert(zeroPay.employees[0]!.dailySalary === 0, "salary 0 allowed");
    assert(zeroPay.finance.dailySalaries === 0, "zero salary in expenses");

    // No combat gate on founder salary / extract (Marco 2026-12-06).
    const updated = await setEmployeeSalary(accountId, accountId, 250);
    assert(
      updated.employees[0]!.dailySalary === 250,
      "founder salary editable without combat gate",
    );
    assert(updated.finance.dailySalaries === 250, "salary in expenses");
    assert(
      updated.finance.maxDailySalaryPerPerson === 10_000,
      "no-income ceiling is always-allowed 10k",
    );
    let overCapBlocked = false;
    try {
      await setEmployeeSalary(accountId, accountId, 10_001);
    } catch (err: unknown) {
      overCapBlocked =
        err instanceof Error &&
        /cannot exceed/i.test(err.message) &&
        (err as { statusCode?: number }).statusCode === 400;
    }
    assert(overCapBlocked, "salary above 10k blocked without lookback income");

    const clock = getGlobalClock();
    const seedClient = await pool.connect();
    try {
      await applyCompanyCashDelta(
        seedClient,
        company.id,
        1_000_000,
        "income",
        "lookback seed for salary cap",
        clock.gameDayUtc,
      );
    } finally {
      seedClient.release();
    }
    const raised = await setEmployeeSalary(accountId, accountId, 50_000);
    assert(
      raised.employees[0]!.dailySalary === 50_000,
      "5% of 1M lookback income allows 50k salary",
    );
    assert(
      raised.finance.maxDailySalaryPerPerson === 50_000,
      "ceiling reflects lookback income",
    );
    let stillBlocked = false;
    try {
      await setEmployeeSalary(accountId, accountId, 50_001);
    } catch (err: unknown) {
      stillBlocked =
        err instanceof Error && /cannot exceed/i.test(err.message);
    }
    assert(stillBlocked, "salary above 5% lookback still blocked");
    const restored = await setEmployeeSalary(accountId, accountId, 250);
    assert(
      restored.employees[0]!.dailySalary === 250,
      "salary restored after cap tests",
    );
    // Pull cash back so later invest asserts stay exact; leave income ledger for lookback.
    const unwind = await pool.connect();
    try {
      await applyCompanyCashDelta(
        unwind,
        company.id,
        -1_000_000,
        "debt_settlement",
        "reverse salary-cap seed cash",
        clock.gameDayUtc,
      );
    } finally {
      unwind.release();
    }
  }

  {
    const invested = await investInCompany(accountId, 10_000);
    assert(invested.cash === 10_000, "invest raises company cash");
    const balanceSeries = balanceSeriesFromLedger(
      invested.finance.recentLedger,
    );
    assert(balanceSeries.length >= 1, "company balance chart has points");
    assert(
      balanceSeries.every((p) => Number.isFinite(p.balance)),
      "company balance points finite",
    );
    assert(
      balanceSeries.some((p) => p.balance >= 10_000),
      "company balance series includes invest level",
    );
  }

  {
    const beforeSeat = await getEntrepeniourStatus(accountId);
    assert(
      beforeSeat.seatOpenCostNow === 10_000_000,
      "status next seat price 10M with HQ only",
    );
    const moneyBefore = beforeSeat.money;
    const branched = await openCompanySeat(accountId, "domo");
    assert(branched.seats.length === 2, "second seat opened");
    assert(
      branched.employeeCap === INITIAL_EMPLOYEE_CAP + 5,
      "cap raised +5 by seat",
    );
    const branch = branched.seats.find((s) => !s.isHq);
    assert(branch?.nationId === "domo", "branch in Domo");
    assert(typeof branch?.nationMod === "number", "branch mod precomputed");
    const expectedIncome = companyDailyGrossIncomeFromSeats(
      branched.productivity,
      branched.seats.map((s) => s.nationMod),
    );
    assert(
      branched.finance.dailyIncome === expectedIncome,
      "finance sums per-seat income",
    );
    assert(
      branched.finance.dailySeatManagement === SEAT_DAILY_MANAGEMENT_COST * 2,
      "2 seats × 10k mgmt",
    );
    const afterSeat = await getEntrepeniourStatus(accountId);
    assert(
      afterSeat.money === moneyBefore - 10_000_000,
      "wallet charged 10M for first extra seat",
    );
    assert(
      afterSeat.seatOpenCostNow === 30_000_000,
      "next seat after first extra = 30M",
    );
    assert(!afterSeat.canAffordNextSeat, "cannot afford 30M next seat");
    let broke = false;
    try {
      await openCompanySeat(accountId, "braka");
    } catch (err) {
      broke =
        err instanceof Error &&
        (err.message.includes("Insufficient") ||
          ("code" in err &&
            (err as { code: string }).code === "INSUFFICIENT_FUNDS"));
    }
    assert(broke, "second extra seat blocked on insufficient funds");
  }

  // Close seat does not lower next open price; HQ cannot be closed.
  {
    const status = await getEntrepeniourStatus(accountId);
    const branch = status.company?.seats.find((s) => !s.isHq);
    const hq = status.company?.seats.find((s) => s.isHq);
    assert(branch && hq, "branch + HQ present before close/move tests");
    let hqBlocked = false;
    try {
      await closeCompanySeat(accountId, hq!.id);
    } catch (err) {
      hqBlocked =
        err instanceof Error && err.message.toLowerCase().includes("hq");
    }
    assert(hqBlocked, "HQ seat cannot be closed directly");

    await pool.query(
      `UPDATE player_state SET money = money + $2 WHERE account_id = $1`,
      [accountId, HQ_MOVE_COST],
    );
    const moneyBeforeMove = (await getEntrepeniourStatus(accountId)).money;
    const moved = await moveCompanyHq(accountId, branch!.id);
    assert(moved.hqNationId === branch!.nationId, "HQ moved to branch nation");
    assert(
      moved.seats.find((s) => s.nationId === branch!.nationId)?.isHq === true,
      "new HQ flag set",
    );
    assert(
      moved.seats.find((s) => s.nationId === hq!.nationId)?.isHq === false,
      "old HQ cleared",
    );
    const afterMove = await getEntrepeniourStatus(accountId);
    assert(
      afterMove.money === moneyBeforeMove - HQ_MOVE_COST,
      "HQ move charged 10M from boss wallet",
    );

    const oldHqSeat = moved.seats.find((s) => s.nationId === hq!.nationId);
    assert(oldHqSeat, "old HQ seat still exists after move");
    const priceBeforeClose = afterMove.seatOpenCostNow;
    const closed = await closeCompanySeat(accountId, oldHqSeat!.id);
    assert(closed.seats.length === 1, "one seat after close");
    assert(closed.seats[0]!.isHq, "remaining seat is HQ");
    const afterClose = await getEntrepeniourStatus(accountId);
    assert(
      afterClose.seatOpenCostNow === priceBeforeClose,
      "closing a seat does not lower next open price",
    );
    assert(
      afterClose.company?.seatsOpenedCount === 2,
      "lifetime seats_opened_count stays at 2 after close",
    );
  }

  // Salaries pay into negative company cash; red counter starts.
  {
    await pool.query(
      `UPDATE player_companies
       SET cash = 500
       WHERE owner_account_id = $1`,
      [accountId],
    );
    await setEmployeeSalary(accountId, accountId, 2_000);
    await pool.query(
      `DELETE FROM world_state WHERE key = 'company_finance_last_settled_game_day'`,
    );
    const finance = await runMidnightCompanyFinance();
    assert(finance.settledDay !== null, "finance settle ran");
    const status = await getEntrepeniourStatus(accountId);
    assert(
      status.company !== null && status.company.cash < 0,
      "company cash went negative after full salary pay",
    );
    assert(
      status.company.negativeCash !== null,
      "negative cash status present",
    );
    const alerts = await listNotifications(accountId, 20, "alerts");
    assert(
      alerts.notifications.some((n) => n.kind === "company_cash_negative"),
      "boss notified when company enters red",
    );
    await setEmployeeSalary(accountId, accountId, 250);
  }

  // Second founding refused
  let refused = false;
  try {
    await foundCompany(accountId, {
      name: "SecondCo",
      nationId: "domo",
      sectorId: "software",
    });
  } catch (err) {
    refused = err instanceof Error && err.message.includes("already");
  }
  assert(refused, "second company rejected");

  // Productivity login tick (same day already marked at founding — force rewind)
  await pool.query(
    `UPDATE company_employees
     SET last_prod_game_day = ((CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date - INTERVAL '1 day')::date,
         productivity = 1
     WHERE account_id = $1`,
    [accountId],
  );
  await tickEmployeeProductivityOnLogin(accountId);
  {
    const status = await getEntrepeniourStatus(accountId);
    assert(status.company?.employees[0]?.productivity === 13, "login +12");
    assert(status.canManage === true, "owner can manage");
  }

  // P2P hire / apply / leave / fire
  {
    const ownerCompanyId = (
      await pool.query<{ id: string }>(
        `SELECT id FROM player_companies WHERE owner_account_id = $1`,
        [accountId],
      )
    ).rows[0]!.id;

    const emailEmp = `smoke-entre-emp-${Date.now()}@example.com`;
    const hashEmp = await hashPassword("smoketest-password");
    const { rows: empRows } = await pool.query<{ id: string }>(
      `INSERT INTO accounts (email, password_hash)
       VALUES ($1, $2) RETURNING id`,
      [emailEmp, hashEmp],
    );
    const empId = empRows[0]!.id;
    await pool.query(
      `INSERT INTO player_state (account_id, money, active_job_id)
       VALUES ($1, $2, 'software_engineer')`,
      [empId, ENTREPENIOUR_PRICE + 100_000],
    );
    await pool.query(
      `INSERT INTO installed_apps (account_id, app_id, paid_price)
       VALUES ($1, 'userfaces', 0), ($1, 'entrepeniour', 0)`,
      [empId],
    );
    const empNick = `Emp${Date.now().toString(36)}`.slice(0, 24);
    await pool.query(
      `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
       VALUES ($1, $2, lower($2), '')`,
      [empId, empNick],
    );

    const firstApp = await applyToCompany(empId, ownerCompanyId);
    assert(firstApp.application.status === "pending", "first application pending");
    const hired = await acceptApplication(accountId, firstApp.application.id);
    assert(
      hired.employees.some((e) => e.accountId === empId),
      "accept application adds employee",
    );
    assert(hired.employeeCount === 2, "headcount 2 after accept");
    {
      const { rows: jobRows } = await pool.query<{
        active_job_id: string | null;
      }>(
        `SELECT active_job_id FROM player_state WHERE account_id = $1`,
        [empId],
      );
      assert(
        jobRows[0]?.active_job_id == null,
        "joining player company clears public NPC job",
      );
    }
    let takeBlocked = false;
    try {
      await takeJob(empId, "crypto_lover");
    } catch (err) {
      takeBlocked =
        err instanceof Error &&
        (err as { statusCode?: number }).statusCode === 409;
    }
    assert(takeBlocked, "public takeJob blocked while at player company");

    const empStatus = await getEntrepeniourStatus(empId);
    assert(empStatus.company === null, "Entre hides employee company desk");
    assert(empStatus.canManage === false, "employee cannot manage");
    assert(empStatus.canLeave === false, "leave is via WorkWorkWork");
    assert(empStatus.employedElsewhere === true, "employedElsewhere flag");
    assert(empStatus.employerName != null, "employer name for Entre note");
    assert(empStatus.canFound === false, "employed viewer cannot found");
    assert(empStatus.openCompanies.length === 0, "Entre has no join list");

    const desk = await getWorkEmployerDesk(empId);
    assert(desk.employed === true, "WWW employee desk active");
    assert(desk.canLeave === true, "WWW can leave");
    assert(desk.company?.id === ownerCompanyId, "WWW shows employer");
    assert(desk.company?.finance != null, "WWW shows company finance");

    let salaryBlocked = false;
    try {
      await setEmployeeSalary(empId, empId, 50);
    } catch (err) {
      salaryBlocked =
        err instanceof Error &&
        (err as { statusCode?: number }).statusCode === 403;
    }
    assert(salaryBlocked, "employee salary edit forbidden");

    let investBlocked = false;
    try {
      await investInCompany(empId, 100);
    } catch (err) {
      investBlocked =
        err instanceof Error &&
        (err as { statusCode?: number }).statusCode === 403;
    }
    assert(investBlocked, "employee invest forbidden");

    let seatBlocked = false;
    try {
      await openCompanySeat(empId, "jota");
    } catch (err) {
      seatBlocked =
        err instanceof Error &&
        (err as { statusCode?: number }).statusCode === 403;
    }
    assert(seatBlocked, "employee open seat forbidden");

    await leaveCompany(empId);
    const afterLeave = await getEntrepeniourStatus(empId);
    assert(afterLeave.company === null, "left company clears membership");
    assert(afterLeave.canLeave === false, "canLeave false when unemployed");
    assert(afterLeave.employedElsewhere === false, "no longer employedElsewhere");
    await takeJob(empId, "crypto_lover");
    {
      const { rows: jobRows } = await pool.query<{
        active_job_id: string | null;
      }>(
        `SELECT active_job_id FROM player_state WHERE account_id = $1`,
        [empId],
      );
      assert(
        jobRows[0]?.active_job_id === "crypto_lover",
        "leaving player company restores public job access",
      );
    }
    await pool.query(
      `UPDATE player_state SET active_job_id = NULL WHERE account_id = $1`,
      [empId],
    );
    const board = await getWorkCompanyBoard(empId, "");
    assert(
      board.bestCompanies.some((c) => c.id === ownerCompanyId) ||
        board.newCompanies.some((c) => c.id === ownerCompanyId),
      "former employer on WWW rankings",
    );
    const named = await getWorkCompanyBoard(
      empId,
      (
        await pool.query<{ name: string }>(
          `SELECT name FROM player_companies WHERE id = $1`,
          [ownerCompanyId],
        )
      ).rows[0]!.name.slice(0, 8),
    );
    assert(
      named.searchResults.some((c) => c.id === ownerCompanyId),
      "WWW live name search finds company",
    );

    const applied = await applyToCompany(empId, ownerCompanyId);
    assert(applied.application.status === "pending", "application pending");
    const pendingBoard = await getWorkCompanyBoard(empId, "");
    assert(
      pendingBoard.myApplications.some((a) => a.id === applied.application.id),
      "WWW board shows pending application",
    );
    const bossView = await getEntrepeniourStatus(accountId);
    assert(
      bossView.incomingApplications.some((a) => a.id === applied.application.id),
      "boss sees incoming application",
    );
    const applicantNotes = await listNotifications(empId, 20);
    assert(
      applicantNotes.notifications.some(
        (n) =>
          n.kind === "system" &&
          n.title === "Application sent" &&
          n.href?.app === "workworkwork",
      ),
      "applicant gets application-sent notification",
    );
    const bossNotes = await listNotifications(accountId, 20);
    assert(
      bossNotes.notifications.some(
        (n) =>
          n.kind === "system" &&
          n.title === "New job applicant" &&
          n.href?.app === "entrepeniour",
      ),
      "boss gets new-applicant notification",
    );

    const emailEmp2 = `smoke-entre-emp2-${Date.now()}@example.com`;
    const hashEmp2 = await hashPassword("smoketest-password");
    const { rows: emp2Rows } = await pool.query<{ id: string }>(
      `INSERT INTO accounts (email, password_hash)
       VALUES ($1, $2) RETURNING id`,
      [emailEmp2, hashEmp2],
    );
    const emp2Id = emp2Rows[0]!.id;
    await pool.query(
      `INSERT INTO player_state (account_id, money) VALUES ($1, 50_000)`,
      [emp2Id],
    );
    // No Entrepeniour install — apply is via WorkWorkWork for any player.
    await pool.query(
      `INSERT INTO installed_apps (account_id, app_id, paid_price)
       VALUES ($1, 'userfaces', 0), ($1, 'workworkwork', 0)`,
      [emp2Id],
    );
    const emp2Nick = `Em2${Date.now().toString(36)}`.slice(0, 24);
    await pool.query(
      `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
       VALUES ($1, $2, lower($2), '')`,
      [emp2Id, emp2Nick],
    );
    const app2 = await applyToCompany(emp2Id, ownerCompanyId);
    await rejectApplication(accountId, app2.application.id);
    const rejectedBoard = await getWorkCompanyBoard(emp2Id, "");
    assert(
      rejectedBoard.myApplications.length === 0,
      "rejected app cleared from pending",
    );

    const rejoined = await acceptApplication(
      accountId,
      applied.application.id,
    );
    assert(
      rejoined.employees.some((e) => e.accountId === empId),
      "accept application hires",
    );

    const fired = await fireEmployee(accountId, empId);
    assert(
      !fired.employees.some((e) => e.accountId === empId),
      "fire removes employee",
    );

    let founderLeaveBlocked = false;
    try {
      await leaveCompany(accountId);
    } catch (err) {
      founderLeaveBlocked =
        err instanceof Error &&
        (err as { statusCode?: number }).statusCode === 400;
    }
    assert(founderLeaveBlocked, "founder cannot leave");
  }

  // Store unlock gate for Entrepeniour (100k) — founding itself is free
  const email2 = `smoke-entre-poor-${Date.now()}@example.com`;
  const hash2 = await hashPassword("smoketest-password");
  const { rows: poor } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash)
     VALUES ($1, $2) RETURNING id`,
    [email2, hash2],
  );
  const poorId = poor[0]!.id;
  await pool.query(
    `INSERT INTO player_state (account_id, money) VALUES ($1, 500)`,
    [poorId],
  );
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0)`,
    [poorId],
  );
  let unlockBlocked = false;
  try {
    await installStoreApp(poorId, "entrepeniour");
  } catch (err) {
    unlockBlocked =
      err instanceof Error && err.message.includes("Insufficient");
  }
  assert(unlockBlocked, "Entrepeniour unlock should fail under 100k");

  // With app already installed (gifted), founding works with empty wallet
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'entrepeniour', 0)`,
    [poorId],
  );
  const freeFound = await foundCompany(poorId, {
    name: "BrokeCo",
    nationId: "jota",
    sectorId: "media",
  });
  assert(freeFound.name === "BrokeCo", "free founding with low money");

  console.log("SMOKE OK: entrepeniour-globalnews23");
  await pool.end();
}

main().catch(async (err) => {
  console.error(err);
  try {
    await pool.end();
  } catch {
    /* ignore */
  }
  process.exit(1);
});

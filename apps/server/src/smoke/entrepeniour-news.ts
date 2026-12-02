/**
 * Smoke: Entrepeniour founding + productivity + GlobalNews23 read-only.
 */
import "dotenv/config";
import {
  COMPANY_FOUNDING_COST,
  EMPLOYEE_PROD_BASE_CAP,
  ENTREPENIOUR_PRICE,
  GLOBALNEWS23_PRICE,
  applyEmployeeMissedDays,
  applyEmployeeProductivityDay,
  companyProductivityForHq,
  nationModForSector,
  nationSectorAffinity,
  WORLD_NATION_IDS,
  INDUSTRY_SECTOR_IDS,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import {
  foundCompany,
  getEntrepeniourStatus,
  tickEmployeeProductivityOnLogin,
} from "../economy/entrepeniour.js";
import { getGlobalNews23Status } from "../economy/globalnews23.js";
import { installStoreApp } from "../economy/store.js";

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
  assert(ENTREPENIOUR_PRICE === 1_000_000, "Entrepeniour Store unlock 1M");
  assert(GLOBALNEWS23_PRICE === 1_000, "GlobalNews23 Store unlock 1000");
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
    "company prod = avg × nationMod",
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
    ENTREPENIOUR_PRICE + GLOBALNEWS23_PRICE,
  ]);
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0)`,
    [accountId],
  );

  {
    const paid = await installStoreApp(accountId, "entrepeniour");
    assert(paid.paid === ENTREPENIOUR_PRICE, "Entrepeniour unlock 1M");
  }
  {
    const paid = await installStoreApp(accountId, "globalnews23");
    assert(paid.paid === GLOBALNEWS23_PRICE, "GlobalNews23 unlock 1000");
  }

  {
    const status = await getEntrepeniourStatus(accountId);
    assert(status.installed, "Entrepeniour installed");
    assert(status.company === null, "no company yet");
    assert(status.canFound, "can found for free once unlocked");
    assert(status.foundingCostNow === 0, "founding cost now 0");
    assert(status.nations.length === 23, "nations listed");
    assert(status.sectors.length === 20, "sectors listed");
    assert(status.money === 0, "unlocks drained wallet");
  }

  {
    const news = await getGlobalNews23Status(accountId);
    assert(news.installed, "GlobalNews23 installed");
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

  {
    const { rows } = await pool.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1`,
      [accountId],
    );
    assert(Number(rows[0]!.money) === 0, "founding free — wallet unchanged");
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
  }

  // Store unlock gate for Entrepeniour (1M) — founding itself is free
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
  assert(unlockBlocked, "Entrepeniour unlock should fail under 1M");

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

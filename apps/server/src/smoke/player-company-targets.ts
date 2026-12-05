/**
 * Smoke: player-founded companies appear as H4CK company targets.
 * Sec = 100 + Σ employee productivity (live). Start steal/scam works.
 */
import "dotenv/config";
import {
  ENTREPENIOUR_PRICE,
  companyTargetSecurity,
  sumEmployeeProductivity,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import {
  foundCompany,
  investInCompany,
} from "../economy/entrepeniour.js";
import { installStoreApp } from "../economy/store.js";
import {
  forceCompleteJob,
  getH4ckStatus,
  startHack,
} from "../h4ck/service.js";
import { resolveTargetSecurity } from "../h4ck/targetSecurity.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function makeAccount(tag: string, money: number): Promise<string> {
  const email = `smoke-pc-tgt-${tag}-${Date.now()}@example.com`;
  const passwordHash = await hashPassword("smoketest-password");
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash)
     VALUES ($1, $2)
     RETURNING id`,
    [email, passwordHash],
  );
  const id = rows[0]!.id;
  await pool.query(
    `INSERT INTO player_state (account_id, money) VALUES ($1, $2)`,
    [id, money],
  );
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0), ($1, 'h4ck', 0)`,
    [id],
  );
  return id;
}

async function main() {
  const ownerId = await makeAccount("owner", ENTREPENIOUR_PRICE + 50_000);
  const attackerId = await makeAccount("attacker", 10_000);

  await installStoreApp(ownerId, "entrepeniour");
  const company = await foundCompany(ownerId, {
    name: "SmokeCorp Targets",
    nationId: "domo",
    sectorId: "software",
  });
  await investInCompany(ownerId, 20_000);

  const { rows: empRows } = await pool.query<{ productivity: number }>(
    `SELECT productivity FROM company_employees WHERE company_id = $1`,
    [company.id],
  );
  const prodSum = sumEmployeeProductivity(empRows.map((e) => e.productivity));
  const expectedSec = companyTargetSecurity(prodSum);
  assert(expectedSec === 100 + prodSum, `Sec formula 100+Σprod (${expectedSec})`);

  const liveSec = await resolveTargetSecurity({
    targetKind: "company",
    targetId: company.id,
  });
  assert(liveSec === expectedSec, `live Sec wires (${liveSec} vs ${expectedSec})`);

  // Bump founder productivity → Sec must move live (not a cached world_targets row)
  await pool.query(
    `UPDATE company_employees SET productivity = 40
     WHERE company_id = $1 AND account_id = $2`,
    [company.id, ownerId],
  );
  const bumpedSec = await resolveTargetSecurity({
    targetKind: "company",
    targetId: company.id,
  });
  assert(bumpedSec === 140, `bumped Sec live (${bumpedSec})`);

  const ownerStatus = await getH4ckStatus(ownerId);
  const ownListed = ownerStatus.targets.find((t) => t.id === company.id);
  assert(ownListed, "owner sees own company for Counter-hack");
  assert(
    ownListed.ownedByViewer === true,
    "own company marked ownedByViewer",
  );

  const attackerStatus = await getH4ckStatus(attackerId);
  const listed = attackerStatus.targets.find((t) => t.id === company.id);
  assert(listed, "attacker lists player company");
  assert(listed.kind === "company", "kind stays company");
  assert(listed.label === "SmokeCorp Targets", "label is company name");
  assert(
    listed.ownedByViewer === false,
    "attacker does not own listed company",
  );
  assert(
    listed.estimates?.steal_data.successChance != null,
    "steal estimate present",
  );
  assert(
    listed.estimates?.steal_data.durationMs != null &&
      listed.estimates.steal_data.durationMs >= 120 * 60_000,
    "company floor duration ≥ 2h",
  );

  // NPC companies still listed alongside
  assert(
    attackerStatus.targets.some((t) => t.id === "company-civicnet-domo"),
    "NPC company still listed",
  );

  const stealJob = await startHack(attackerId, {
    hackType: "steal_data",
    targetId: company.id,
    targetKind: "company",
  });
  assert(stealJob.targetKind === "company", "steal job kind");
  assert(stealJob.targetId === company.id, "steal job id");
  await forceCompleteJob(attackerId, "succeeded");

  const afterSteal = await getH4ckStatus(attackerId);
  const packet = afterSteal.packets.find(
    (p) => p.subjectKind === "company" && p.subjectId === company.id,
  );
  assert(packet, "intel packet on player company");
  assert(packet.usableForScamSale, "packet usable for scam");

  const { rows: cashBeforeRows } = await pool.query<{ cash: string }>(
    `SELECT cash::text FROM player_companies WHERE id = $1`,
    [company.id],
  );
  const cashBefore = Number(cashBeforeRows[0]!.cash);
  assert(cashBefore >= 20_000, "company has cash to scam");

  await startHack(attackerId, {
    hackType: "scam",
    targetId: company.id,
    targetKind: "company",
    packetId: packet.id,
  });
  await forceCompleteJob(attackerId, "succeeded");

  const { rows: cashAfterRows } = await pool.query<{ cash: string }>(
    `SELECT cash::text FROM player_companies WHERE id = $1`,
    [company.id],
  );
  const cashAfter = Number(cashAfterRows[0]!.cash);
  assert(cashAfter < cashBefore, "scam drained company cash");

  const { rows: ledger } = await pool.query<{ kind: string; amount: string }>(
    `SELECT kind, amount::text FROM company_cash_ledger
     WHERE company_id = $1 AND kind = 'scam_loss'
     ORDER BY created_at DESC LIMIT 1`,
    [company.id],
  );
  assert(ledger[0], "scam_loss ledger entry");
  assert(Number(ledger[0]!.amount) < 0, "scam_loss amount negative");

  let blockedOwn = false;
  try {
    await startHack(ownerId, {
      hackType: "steal_data",
      targetId: company.id,
      targetKind: "company",
    });
  } catch (err) {
    blockedOwn = err instanceof Error && /own company/i.test(err.message);
  }
  assert(blockedOwn, "cannot start hack on own company");

  console.log("SMOKE OK: player company H4CK targets");
  console.log(
    JSON.stringify(
      {
        companyId: company.id,
        secLive: bumpedSec,
        cashBefore,
        cashAfter,
        take: cashBefore - cashAfter,
      },
      null,
      2,
    ),
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });

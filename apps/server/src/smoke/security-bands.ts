/**
 * Smoke: NPC + company world targets form a soft→elite security pyramid.
 */
import "dotenv/config";
import {
  isSecurityPyramid,
  securityBandForCompany,
  securityBandForNpc,
  type SecurityBandId,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { resolveTargetSecurity } from "../h4ck/targetSecurity.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function main() {
  const { rows } = await pool.query<{
    id: string;
    kind: "npc" | "company" | "state";
    sec_rating: number;
  }>(
    `SELECT id, kind, sec_rating FROM world_targets
     WHERE kind IN ('npc', 'company')
     ORDER BY kind, sec_rating, id`,
  );

  const npcCounts: Partial<Record<SecurityBandId, number>> = {};
  const companyCounts: Partial<Record<SecurityBandId, number>> = {};

  for (const row of rows) {
    const sec = await resolveTargetSecurity({
      targetKind: row.kind === "npc" ? "npc" : "company",
      targetId: row.id,
    });
    assert(sec === row.sec_rating, `${row.id} sec_rating wired (${sec})`);
    if (row.kind === "npc") {
      const band = securityBandForNpc(sec);
      npcCounts[band] = (npcCounts[band] ?? 0) + 1;
    } else {
      const band = securityBandForCompany(sec);
      companyCounts[band] = (companyCounts[band] ?? 0) + 1;
    }
  }

  const npcTotal = Object.values(npcCounts).reduce((a, b) => a + (b ?? 0), 0);
  const companyTotal = Object.values(companyCounts).reduce(
    (a, b) => a + (b ?? 0),
    0,
  );
  assert(npcTotal >= 10, `enough NPCs (got ${npcTotal})`);
  assert(companyTotal >= 20, `enough companies (got ${companyTotal})`);
  assert(isSecurityPyramid(npcCounts), `NPC pyramid ${JSON.stringify(npcCounts)}`);
  assert(
    isSecurityPyramid(companyCounts),
    `company pyramid ${JSON.stringify(companyCounts)}`,
  );

  // Soft Gambero targets stay in soft company band
  const civic = await resolveTargetSecurity({
    targetKind: "company",
    targetId: "company-civicnet-domo",
  });
  assert(
    securityBandForCompany(civic) === "soft",
    "CivicNet Domo stays soft",
  );

  console.log("SMOKE OK: security band pyramid");
  console.log(JSON.stringify({ npcCounts, companyCounts, npcTotal, companyTotal }, null, 2));
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });

/**
 * Smoke: NPC + company world targets form a soft→elite security pyramid.
 * Also: 23 nation state targets with Sec = 250 × seed temp power.
 */
import "dotenv/config";
import {
  DUNA_THE_DOG_NPC_ID,
  DUNA_THE_DOG_NPC_MONEY,
  DUNA_THE_DOG_NPC_SEC,
  HARDENED_RACK_NPC_ID,
  HARDENED_RACK_NPC_MONEY,
  HARDENED_RACK_NPC_SEC,
  WORLD_NATION_IDS,
  isSecurityPyramid,
  securityBandForCompany,
  securityBandForNpc,
  stateTargetSecurity,
  stateWorldTargetId,
  type SecurityBandId,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { ensureNationPrefsSeeded } from "../economy/nationPrefs.js";
import {
  liveNationPower,
  syncNationRelationsFromPrefs,
} from "../economy/nationRelations.js";
import { syncWorldNpcCompanyMoney } from "../economy/worldTargetMoney.js";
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
  assert((npcCounts.elite ?? 0) === 2, "elite NPCs = IndustrialPLC + HardenedRack");
  assert(
    (npcCounts.soft ?? 0) >= 7,
    `soft NPCs include DunaTheDog (got soft=${npcCounts.soft})`,
  );

  {
    const { rows: rack } = await pool.query<{
      sec_rating: number;
      money: string;
      label: string;
    }>(
      `SELECT sec_rating, money::text, label FROM world_targets WHERE id = $1`,
      [HARDENED_RACK_NPC_ID],
    );
    assert(rack.length === 1, "HardenedRack_NPC seeded");
    assert(rack[0]!.sec_rating === HARDENED_RACK_NPC_SEC, "HardenedRack sec 62");
    assert(Number(rack[0]!.money) === HARDENED_RACK_NPC_MONEY, "HardenedRack money 500k");
    assert(rack[0]!.label === "HardenedRack_NPC", "HardenedRack provisional label");

    const { rows: halfM } = await pool.query<{ id: string }>(
      `SELECT id FROM world_targets
       WHERE kind = 'npc' AND money = $1`,
      [HARDENED_RACK_NPC_MONEY],
    );
    assert(
      halfM.length === 1 && halfM[0]!.id === HARDENED_RACK_NPC_ID,
      "only HardenedRack has 500k among person NPCs",
    );

    const { rows: duna } = await pool.query<{
      sec_rating: number;
      money: string;
      label: string;
    }>(
      `SELECT sec_rating, money::text, label FROM world_targets WHERE id = $1`,
      [DUNA_THE_DOG_NPC_ID],
    );
    assert(duna.length === 1, "DunaTheDog seeded");
    assert(duna[0]!.sec_rating === DUNA_THE_DOG_NPC_SEC, "DunaTheDog sec 1");
    assert(Number(duna[0]!.money) === DUNA_THE_DOG_NPC_MONEY, "DunaTheDog money 10");
    assert(duna[0]!.label === "DunaTheDog", "DunaTheDog label");

    await syncWorldNpcCompanyMoney();
    const { rows: after } = await pool.query<{ money: string }>(
      `SELECT money::text FROM world_targets WHERE id = $1`,
      [HARDENED_RACK_NPC_ID],
    );
    assert(
      Number(after[0]!.money) === HARDENED_RACK_NPC_MONEY,
      "sync keeps HardenedRack at 500k",
    );
    const { rows: afterDuna } = await pool.query<{ money: string }>(
      `SELECT money::text FROM world_targets WHERE id = $1`,
      [DUNA_THE_DOG_NPC_ID],
    );
    assert(
      Number(afterDuna[0]!.money) === DUNA_THE_DOG_NPC_MONEY,
      "sync keeps DunaTheDog at 10",
    );
  }

  // Soft Gambero targets stay in soft company band
  const civic = await resolveTargetSecurity({
    targetKind: "company",
    targetId: "company-civicnet-domo",
  });
  assert(
    securityBandForCompany(civic) === "soft",
    "CivicNet Domo stays soft",
  );

  await ensureNationPrefsSeeded();
  await syncNationRelationsFromPrefs();

  // 23 nation states: ids + Sec wired to live taste power; placeholders gone
  const { rows: states } = await pool.query<{
    id: string;
    sec_rating: number;
  }>(
    `SELECT id, sec_rating FROM world_targets
     WHERE kind = 'state'
     ORDER BY id`,
  );
  assert(states.length === 23, `expected 23 states (got ${states.length})`);
  const stateIds = new Set(states.map((s) => s.id));
  assert(!stateIds.has("state-portalia"), "Portalia retired");
  assert(!stateIds.has("state-nordwick"), "Nordwick retired");
  for (const nationId of WORLD_NATION_IDS) {
    const id = stateWorldTargetId(nationId);
    const row = states.find((s) => s.id === id);
    assert(row, `missing state target ${id}`);
    const expected = stateTargetSecurity(await liveNationPower(nationId));
    assert(
      row.sec_rating === expected,
      `${id} sec_rating ${row.sec_rating} ≠ live ${expected}`,
    );
    const wired = await resolveTargetSecurity({
      targetKind: "state",
      targetId: id,
    });
    assert(wired === expected, `${id} resolveTargetSecurity wired`);
  }

  console.log("SMOKE OK: security band pyramid + 23 state targets");
  console.log(
    JSON.stringify(
      { npcCounts, companyCounts, npcTotal, companyTotal, stateCount: states.length },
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

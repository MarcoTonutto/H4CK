/**
 * Local smoke for H4CK: Steal data, Scam, NPC sale, memory cap, newbie shield.
 */
import "dotenv/config";
import {
  MEMORY_CAP_NO_SERVER,
  NEWBIE_DATA_THRESHOLD,
  NEWBIE_PROTECTION_DAYS,
  NPC_DATA_SALE_PRICE_PER_UNIT,
  SCAM_MIN_TAKE,
  STEAL_QTY_MAX,
  STEAL_QTY_MIN,
  computeScamTake,
  hackDurationMinutes,
  hackSuccessChance,
  npcSalePrice,
  rollStealPacketQty,
  statePowerFromSeed,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import { attemptStartAi, attemptStealData } from "../economy/hooks.js";
import { setMemoryUsedForTests } from "../economy/memory.js";
import { installStoreApp } from "../economy/store.js";
import {
  forceCompleteJob,
  getH4ckStatus,
  searchTargetsFor,
  sellPacketToNpc,
  startHack,
} from "../h4ck/service.js";
import { isNewbieProtected, playDaysSince } from "../h4ck/newbie.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function makeAccount(email: string): Promise<string> {
  const passwordHash = await hashPassword("smoketest-password");
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash)
     VALUES ($1, $2)
     RETURNING id`,
    [email, passwordHash],
  );
  const id = rows[0]!.id;
  await pool.query(`INSERT INTO player_state (account_id) VALUES ($1)`, [id]);
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0)`,
    [id],
  );
  return id;
}

async function main() {
  const stamp = Date.now();
  const attackerId = await makeAccount(`smoke-h4ck-a-${stamp}@example.com`);
  const victimId = await makeAccount(`smoke-h4ck-v-${stamp}@example.com`);

  await installStoreApp(attackerId, "h4ck");
  await installStoreApp(attackerId, "moneybank");

  // Claim nicks so victim appears in target list
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
     VALUES ($1, $2, lower($2), '')`,
    [attackerId, `Atk${stamp.toString(36).slice(-6)}`],
  );
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
     VALUES ($1, $2, lower($2), '')`,
    [victimId, `Vic${stamp.toString(36).slice(-6)}`],
  );

  // --- Shared helpers ---
  assert(NPC_DATA_SALE_PRICE_PER_UNIT === 100, "NPC sale unit is 100");
  assert(npcSalePrice(3) === 3 * NPC_DATA_SALE_PRICE_PER_UNIT, "NPC 100×qty");
  assert(STEAL_QTY_MIN === 10 && STEAL_QTY_MAX === 20, "steal qty range 10–20");
  {
    const samples = Array.from({ length: 200 }, () => rollStealPacketQty());
    assert(
      samples.every((q) => q >= STEAL_QTY_MIN && q <= STEAL_QTY_MAX),
      "rollStealPacketQty stays in [10,20]",
    );
    assert(samples.includes(STEAL_QTY_MIN), "roll hits min 10");
    assert(samples.includes(STEAL_QTY_MAX), "roll hits max 20");
    assert(
      rollStealPacketQty(() => 0) === STEAL_QTY_MIN,
      "rng 0 → qty min",
    );
    assert(
      rollStealPacketQty(() => 0.999) === STEAL_QTY_MAX,
      "rng ~1 → qty max",
    );
  }
  assert(computeScamTake(400, false) === 400, "scam takes all if <500");
  assert(computeScamTake(10_000, false) === 500, "scam min 500 at 5%");
  assert(computeScamTake(10_000, true) === 1000, "scam 10% with server");

  // --- Newbie shield ---
  {
    const now = new Date();
    const young = isNewbieProtected(10, now, now);
    assert(young.protected === true, "newbie <50 data protected");
    assert(young.playDays === 0, "play day 0");

    const richNewbie = isNewbieProtected(NEWBIE_DATA_THRESHOLD, now, now);
    assert(richNewbie.protected === false, ">=50 data not protected");

    const old = new Date(now.getTime() - NEWBIE_PROTECTION_DAYS * 86_400_000);
    const aged = isNewbieProtected(5, old, now);
    assert(aged.protected === false, "after 30 play days always vulnerable");
    assert(
      playDaysSince(old, now) >= NEWBIE_PROTECTION_DAYS,
      "play days count UTC boundaries",
    );
  }

  // Fresh victim has 0 data → protected
  {
    let blocked = false;
    try {
      await startHack(attackerId, {
        hackType: "steal_data",
        targetId: victimId,
        targetKind: "player",
      });
    } catch (err) {
      blocked =
        err instanceof Error &&
        "code" in err &&
        (err as { code: string }).code === "NEWBIE_PROTECTED";
    }
    assert(blocked, "cannot steal from newbie <50 data");
  }

  // Age the victim past protection window
  await pool.query(
    `UPDATE accounts SET created_at = now() - interval '31 days' WHERE id = $1`,
    [victimId],
  );

  // --- Memory full blocks Steal + Start AI ---
  {
    const client = await pool.connect();
    try {
      await setMemoryUsedForTests(client, attackerId, MEMORY_CAP_NO_SERVER);
    } finally {
      client.release();
    }

    let stealBlocked = false;
    try {
      await attemptStealData(attackerId, "npc-cafe-wifi");
    } catch (err) {
      stealBlocked =
        err instanceof Error &&
        "code" in err &&
        (err as { code: string }).code === "MEMORY_FULL";
    }
    assert(stealBlocked, "steal blocked at full memory");

    let aiBlocked = false;
    try {
      await attemptStartAi(attackerId);
    } catch (err) {
      aiBlocked =
        err instanceof Error &&
        "code" in err &&
        (err as { code: string }).code === "MEMORY_FULL";
    }
    assert(aiBlocked, "start AI blocked at full memory");

    const client2 = await pool.connect();
    try {
      await setMemoryUsedForTests(client2, attackerId, 0);
    } finally {
      client2.release();
    }
  }

  // --- Steal data from NPC (force success) ---
  {
    const job = await startHack(attackerId, {
      hackType: "steal_data",
      targetId: "npc-cafe-wifi",
      targetKind: "npc",
    });
    assert(job.status === "running", "steal job running");
    assert(job.hackType === "steal_data", "type steal");

    // CafeWiFi soft band: sec_rating 2 (seeded)
    const cafeSec = 2;
    const expectedChance = hackSuccessChance(1, cafeSec); // no server → P=1
    assert(
      Math.abs(job.successChance - expectedChance) < 0.002,
      `success uses Power formula (got ${job.successChance}, want ~${expectedChance})`,
    );
    const expectedMin = hackDurationMinutes({
      hackType: "steal_data",
      secTarget: cafeSec,
      speed: 1,
      targetKind: "npc",
    });
    const durationMin =
      (new Date(job.endsAt).getTime() - new Date(job.startedAt).getTime()) /
      60_000;
    assert(
      Math.abs(durationMin - expectedMin) < 0.5,
      `duration uses Speed formula (~${expectedMin}m, got ${durationMin})`,
    );

    const statusAxes = await getH4ckStatus(attackerId);
    assert(statusAxes.stats.power === 1, "H4CK status power 1 without server");
    assert(statusAxes.levels.memoryLevel === 0, "memory level 0");

    const done = await forceCompleteJob(attackerId, "succeeded");
    assert(done.status === "succeeded", "steal succeeded");
    const stolenQty = Number((done.result as { qty?: number })?.qty ?? 0);
    assert(
      stolenQty >= STEAL_QTY_MIN && stolenQty <= STEAL_QTY_MAX,
      `steal qty in [10,20] (got ${stolenQty})`,
    );

    const status = await getH4ckStatus(attackerId);
    assert(status.packets.length === 1, "one persistent packet");
    assert(status.packets[0]!.qty === stolenQty, "packet qty matches steal");
    assert(status.memory.used === stolenQty, "memory used += qty");
    assert(status.activeJob === null, "no running job");

    // Victim NPC stock unchanged (seed stock is independent of steal yield)
    const { rows } = await pool.query<{ data_stock: number }>(
      `SELECT data_stock FROM world_targets WHERE id = 'npc-cafe-wifi'`,
    );
    assert(rows[0]!.data_stock === 4, "NPC stock not consumed");
  }

  // --- Scam does not consume packet; takes money (min 500) ---
  {
    await pool.query(
      `UPDATE world_targets SET money = 8000 WHERE id = 'npc-cafe-wifi'`,
    );
    const beforeMoney = (
      await pool.query<{ money: string }>(
        `SELECT money::text FROM player_state WHERE account_id = $1`,
        [attackerId],
      )
    ).rows[0]!.money;

    const packetId = (await getH4ckStatus(attackerId)).packets[0]!.id;
    await startHack(attackerId, {
      hackType: "scam",
      targetId: "npc-cafe-wifi",
      targetKind: "npc",
      packetId,
    });
    const scam = await forceCompleteJob(attackerId, "succeeded");
    assert(scam.status === "succeeded", "scam succeeded");
    const amount = Number((scam.result as { amount?: number }).amount ?? 0);
    assert(amount >= SCAM_MIN_TAKE, `scam take >= ${SCAM_MIN_TAKE}`);

    const after = await getH4ckStatus(attackerId);
    assert(after.packets.length === 1, "scam did not consume packet");
    assert(
      after.money === Number(beforeMoney) + amount,
      "attacker credited scam loot",
    );
  }

  // --- Steal from aged victim player (no stock loss) ---
  {
    await pool.query(
      `UPDATE player_state SET memory_used = 20, money = 3000 WHERE account_id = $1`,
      [victimId],
    );
    // Fake victim packets so memory_used is coherent (optional)
    await startHack(attackerId, {
      hackType: "steal_data",
      targetId: victimId,
      targetKind: "player",
    });
    const stolen = await forceCompleteJob(attackerId, "succeeded");
    assert(stolen.status === "succeeded", "player steal ok");

    const { rows } = await pool.query<{ memory_used: number; money: string }>(
      `SELECT memory_used, money::text FROM player_state WHERE account_id = $1`,
      [victimId],
    );
    assert(rows[0]!.memory_used === 20, "victim stock unchanged after steal");
    assert(Number(rows[0]!.money) === 3000, "victim money unchanged after steal");
  }

  // --- NPC sale 100×qty frees memory ---
  {
    const status = await getH4ckStatus(attackerId);
    const packet = status.packets.find((p) => p.subjectId === "npc-cafe-wifi");
    assert(packet, "cafe packet still held");
    const usedBefore = status.memory.used;
    const moneyBefore = status.money;
    const sale = await sellPacketToNpc(attackerId, packet!.id);
    assert(
      sale.paid === packet!.qty * NPC_DATA_SALE_PRICE_PER_UNIT,
      "sale 100×qty",
    );
    assert(sale.paid === packet!.qty * 100, "sale uses unit price 100");
    const after = await getH4ckStatus(attackerId);
    assert(
      after.memory.used === usedBefore - packet!.qty,
      "memory freed on sale",
    );
    assert(after.money === moneyBefore + sale.paid, "sale credited");
    assert(
      !after.packets.some((p) => p.id === packet!.id),
      "packet removed after sale",
    );
  }

  // --- Target picker search (person / company / nation) ---
  {
    const emptyPerson = await searchTargetsFor(attackerId, {
      category: "person",
      q: "",
    });
    assert(emptyPerson.results.length === 0, "person empty q → no results");

    const cafe = await searchTargetsFor(attackerId, {
      category: "person",
      q: "Cafe",
    });
    assert(
      cafe.results.some((t) => t.id === "npc-cafe-wifi"),
      "person search finds CafeWiFi NPC",
    );

    const victimNick = (
      await pool.query<{ nick: string }>(
        `SELECT nick FROM userfaces_profiles WHERE account_id = $1`,
        [victimId],
      )
    ).rows[0]!.nick;
    const players = await searchTargetsFor(attackerId, {
      category: "person",
      q: victimNick.slice(0, 3),
    });
    assert(
      players.results.some((t) => t.id === victimId && t.kind === "player"),
      "person search finds player nick prefix",
    );

    const cos = await searchTargetsFor(attackerId, {
      category: "company",
      q: "a",
    });
    assert(cos.results.length > 0, "company search returns matches");
    assert(
      cos.results.every((t) => t.kind === "company"),
      "company search only companies",
    );

    const nations = await searchTargetsFor(attackerId, {
      category: "nation",
    });
    assert(nations.results.length >= 20, "nation list has geopolitics states");
    assert(
      nations.results.every((t) => t.kind === "state" && t.power != null),
      "nation results are states with power",
    );
    for (let i = 1; i < nations.results.length; i++) {
      assert(
        (nations.results[i - 1]!.power ?? 0) >=
          (nations.results[i]!.power ?? 0),
        "nations sorted strongest-first",
      );
    }
    const top = nations.results[0]!;
    const goliaPower = statePowerFromSeed("golia");
    assert(
      (top.power ?? 0) >= goliaPower || top.id === "state-golia",
      "top nation power is among strongest seeds",
    );

    const scamOnly = await searchTargetsFor(attackerId, {
      category: "person",
      q: "Cafe",
      usableOnly: true,
    });
    // Packet was sold earlier — Cafe may no longer have usable intel
    assert(
      scamOnly.results.every((t) => t.hasUsableIntel),
      "usableOnly filters to intel-bearing targets",
    );
  }

  // Cleanup
  await pool.query(`DELETE FROM accounts WHERE id = ANY($1::uuid[])`, [
    [attackerId, victimId],
  ]);

  console.log(
    "SMOKE OK: h4ck steal / scam / npc sale / memory / newbie / target search",
  );
  console.log(
    JSON.stringify(
      {
        npcSalePerUnit: NPC_DATA_SALE_PRICE_PER_UNIT,
        scamMin: SCAM_MIN_TAKE,
        newbieData: NEWBIE_DATA_THRESHOLD,
        newbieDays: NEWBIE_PROTECTION_DAYS,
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

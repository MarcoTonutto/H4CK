/**
 * Local smoke for Store + ServerHub four axes + memory gates (no HTTP server).
 */
import "dotenv/config";
import {
  AXIS_UPGRADE_BASE_COST,
  AXIS_UPGRADE_COST_MULT,
  BACKUP_COST,
  BIG_BLACK_MARKET_PRICE,
  ENTREPENIOUR_PRICE,
  FIRST_SERVER_COST,
  GLOBALNEWS23_PRICE,
  H4CK_PRICE,
  MEMORY_CAP_FIRST_SERVER,
  MEMORY_CAP_NO_SERVER,
  MEMORY_COST_MULT,
  SERVERHUB_PRICE,
  STORE_CATALOG,
  WORKWORKWORK_PRICE,
  SERVER_AXIS_BLURBS,
  SERVER_AXIS_LABELS,
  SPEED_UPGRADE_COST_MULT,
  lootAxisDisplayValue,
  axisStat,
  axisUpgradeCost,
  axisUpgradeCumulativeCost,
  hackSuccessChance,
  memoryCapForLevel,
  memoryUpgradeCost,
  purchasePrice,
  stealMinutes,
  HACK_TIME_FLOOR_PLAYER_MIN,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import { attemptBuyData, attemptStealData } from "../economy/hooks.js";
import { setMemoryUsedForTests } from "../economy/memory.js";
import {
  createBackup,
  getServerHubStatus,
  upgradeServerAxis,
} from "../economy/serverhub.js";
import {
  getStoreStatus,
  installStoreApp,
  listInstalledAppIds,
  saveHomeLayout,
} from "../economy/store.js";
import { grantInventoryComponent } from "../economy/inventoryItems.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function main() {
  // Pure formula checks
  assert(memoryCapForLevel(0) === MEMORY_CAP_NO_SERVER, "cap L0 = 100");
  assert(memoryCapForLevel(1) === MEMORY_CAP_FIRST_SERVER, "cap L1 = 1000");
  assert(memoryCapForLevel(2) === 5_000, "cap L2 = 5000");
  assert(memoryUpgradeCost(0) === FIRST_SERVER_COST, "first server 1000");
  assert(
    memoryUpgradeCost(1) === FIRST_SERVER_COST * MEMORY_COST_MULT,
    "memory L1→2 ×11",
  );
  assert(MEMORY_COST_MULT === 11, "Disk cost ×11");
  assert(axisUpgradeCost(0, "power") === 2_000, "power first list 2000");
  assert(axisUpgradeCost(0, "speed") === 2_000, "bandwidth first list 2000");
  assert(AXIS_UPGRADE_BASE_COST === 2_200, "axis base 2200");
  assert(AXIS_UPGRADE_COST_MULT === 1.82, "CPU/Firewall ×1.82");
  assert(SPEED_UPGRADE_COST_MULT === 1.5, "Bandwidth ×1.50");
  assert(axisUpgradeCost(1, "power") === 4_000, "power next list 4000");
  assert(axisUpgradeCost(1, "security") === 4_000, "firewall next list 4000");
  assert(axisUpgradeCost(1, "speed") === 3_000, "bandwidth next list 3000");
  assert(axisUpgradeCost(2, "speed") === 5_000, "bandwidth L2→3 list 5000");
  assert(
    axisUpgradeCumulativeCost(5, "speed") ===
      [0, 1, 2, 3, 4].reduce((s, lv) => s + axisUpgradeCost(lv, "speed"), 0),
    "bandwidth cum L5 from formula",
  );
  assert(
    axisUpgradeCumulativeCost(5, "power") ===
      [0, 1, 2, 3, 4].reduce((s, lv) => s + axisUpgradeCost(lv, "power"), 0),
    "power cum L5 from formula",
  );
  assert(axisStat(false, 0) === 1, "no server stats = 1");
  assert(axisStat(true, 0) === 10, "server base = 10");
  assert(Math.abs(axisStat(true, 1) - 12) < 1e-9, "server L1 = 12");
  const peer = hackSuccessChance(10, 10);
  assert(peer > 0.7 && peer < 0.85, `peer success ~80% (got ${peer})`);
  assert(
    stealMinutes(10, 10, HACK_TIME_FLOOR_PLAYER_MIN) === 240,
    "peer steal 240 min (×2)",
  );

  const email = `smoke-store-${Date.now()}@example.com`;
  const passwordHash = await hashPassword("smoketest-password");

  const { rows: accounts } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash)
     VALUES ($1, $2)
     RETURNING id`,
    [email, passwordHash],
  );
  const accountId = accounts[0]!.id;
  await pool.query(`INSERT INTO player_state (account_id) VALUES ($1)`, [
    accountId,
  ]);
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0)`,
    [accountId],
  );
  // Tutorial Store apps are gated by Gambero; mark onboarding done so this
  // smoke can exercise Store/ServerHub install paths (free Get after unlock).
  await pool.query(
    `INSERT INTO gambero_onboarding (account_id, step, completed_at)
     VALUES ($1, 'done', now())
     ON CONFLICT (account_id) DO UPDATE
       SET step = 'done', completed_at = COALESCE(gambero_onboarding.completed_at, now())`,
    [accountId],
  );

  // Fresh account: UserFaces + Store on home; no server; cap 100
  {
    const installed = await listInstalledAppIds(accountId);
    assert(installed.includes("userfaces"), "UserFaces should be preinstalled");
    assert(installed.includes("store"), "Store is always on home");
    assert(installed[0] === "store", "Store is first on the home grid");
    assert(!installed.includes("serverhub"), "ServerHub not installed yet");

    const { rows } = await pool.query<{
      memory_cap: number;
      has_server: boolean;
      memory_level: number;
      power_level: number;
    }>(
      `SELECT memory_cap, has_server, memory_level, power_level
       FROM player_state WHERE account_id = $1`,
      [accountId],
    );
    assert(rows[0]!.memory_cap === MEMORY_CAP_NO_SERVER, "default cap 100");
    assert(rows[0]!.has_server === false, "starts without server");
    assert(rows[0]!.memory_level === 0, "memory level 0");
    assert(rows[0]!.power_level === 0, "power level 0");
  }

  // MoneyBank and F.I.G.A. stay free; tutorial apps Get free after Gambero unlock
  // (catalog list prices stay as economy truth).
  await installStoreApp(accountId, "moneybank");
  {
    const figaInstall = await installStoreApp(accountId, "figa");
    assert(figaInstall.paid === 0, "F.I.G.A. install is free");
  }
  await pool.query(
    `UPDATE player_state SET money = $2 WHERE account_id = $1`,
    [accountId, WORKWORKWORK_PRICE + H4CK_PRICE],
  );
  const www = await installStoreApp(accountId, "workworkwork");
  assert(www.paid === 0, "WorkWorkWork is free after Gambero unlock");
  const h4ckInstall = await installStoreApp(accountId, "h4ck");
  assert(h4ckInstall.paid === 0, "H4CK is free after Gambero unlock");
  {
    const store = await getStoreStatus(accountId);
    assert(
      store.catalog.find((c) => c.listing.id === "moneybank")?.listing.free ===
        true,
      "MoneyBank remains free",
    );
    assert(
      store.catalog.find((c) => c.listing.id === "figa")?.listing.free === true,
      "F.I.G.A. remains free",
    );
    assert(
      store.installedAppIds.includes("figa"),
      "F.I.G.A. installed after free download",
    );
    assert(
      store.catalog.find((c) => c.listing.id === "workworkwork")?.listing
        .price === WORKWORKWORK_PRICE,
      "WorkWorkWork unlock 50",
    );
    assert(
      store.catalog.find((c) => c.listing.id === "h4ck")?.listing.price ===
        H4CK_PRICE,
      "H4CK unlock 200",
    );
    assert(
      store.catalog.find((c) => c.listing.id === "serverhub")?.listing.price ===
        SERVERHUB_PRICE,
      "ServerHub unlock 100",
    );
    assert(
      store.catalog.find((c) => c.listing.id === "entrepeniour")?.listing
        .price === ENTREPENIOUR_PRICE,
      "Entrepeniour unlock 100k",
    );
    assert(
      store.catalog.find((c) => c.listing.id === "globalnews23")?.listing
        .price === GLOBALNEWS23_PRICE,
      "GlobalNews23 free unlock",
    );
    assert(
      store.catalog.find((c) => c.listing.id === "globalnews23")?.listing
        .free === true,
      "GlobalNews23 is free",
    );
    assert(
      !store.installedAppIds.includes("globalnews23"),
      "GlobalNews23 not preinstalled",
    );
    const blurbs: Record<string, string> = {
      moneybank: "See your money and every payment.",
      workworkwork: "Take a job and get paid every day.",
      h4ck: "Steal data from targets, or scam them for money.",
      serverhub: "Grow Disk space, speed up hacks, and back up data.",
      bitch: "Find who holds your data and remove those copies.",
      aiagents: "Crawlers steal data on easy targets while you do other work.",
      bigblackmarket:
        "Trade data, collectible cards, and viruses. Your inventory lives here.",
      entrepeniour: "Found your company and manage your team.",
      globalnews23: "Read the world: nations, products, and relations.",
      figa: "One button duel: guard when still, strike when they are open, climb the arena leaderboard.",
    };
    for (const [id, expected] of Object.entries(blurbs)) {
      const got = store.catalog.find((c) => c.listing.id === id)?.listing.blurb;
      assert(got === expected, `${id} blurb player-facing (${got})`);
    }
  }

  // Free Store download (same path as MoneyBank): GlobalNews23
  {
    const gn = await installStoreApp(accountId, "globalnews23");
    assert(gn.paid === 0, `GlobalNews23 paid ${gn.paid}`);
    const store = await getStoreStatus(accountId);
    assert(
      store.installedAppIds.includes("globalnews23"),
      "GlobalNews23 installed after free Get",
    );
  }

  // ServerHub free after Gambero unlock; Entrepeniour still paid
  await pool.query(
    `UPDATE player_state SET money = $2 WHERE account_id = $1`,
    [accountId, ENTREPENIOUR_PRICE],
  );
  {
    const sh = await installStoreApp(accountId, "serverhub");
    assert(sh.paid === 0, `ServerHub paid ${sh.paid} (Gambero unlock)`);
  }
  {
    const ep = await installStoreApp(accountId, "entrepeniour");
    assert(ep.paid === ENTREPENIOUR_PRICE, `Entrepeniour paid ${ep.paid}`);
  }
  assert(GLOBALNEWS23_PRICE === 0, "GlobalNews23 price 0");
  {
    const store = await getStoreStatus(accountId);
    assert(
      store.installedAppIds.includes("serverhub"),
      "serverhub installed",
    );
    assert(Array.isArray(store.homeLayout), "homeLayout array");
    assert(
      store.homeLayout.some(
        (item) => item.kind === "widget" && item.id === "bank",
      ),
      "bank widget after MoneyBank",
    );
    assert(
      store.homeLayout.every((item) => item.kind === "app" || item.id === "bank"),
      "only MoneyBank widget is reorderable; H4CK countdown is decorative",
    );
    const reordered = await saveHomeLayout(accountId, [
      "widget:bank",
      "app:store",
      "app:userfaces",
    ]);
    assert(
      reordered[0]?.kind === "widget" && reordered[0].id === "bank",
      "home layout reorder persists bank first",
    );
  }

  // BigBlackMarket: after Gambero unlock, Get is free (catalog price stays).
  const moneyBeforeBm = (
    await pool.query<{ money: string }>(
      `SELECT money::text FROM player_state WHERE account_id = $1`,
      [accountId],
    )
  ).rows[0]!.money;
  const bm = await installStoreApp(accountId, "bigblackmarket");
  assert(bm.paid === 0, `BM paid ${bm.paid} (Gambero unlock)`);
  assert(
    String(bm.balanceAfter) === moneyBeforeBm ||
      bm.balanceAfter === Number(moneyBeforeBm),
    "BM free Get does not drain wallet",
  );
  assert(
    STORE_CATALOG.bigblackmarket.price === BIG_BLACK_MARKET_PRICE,
    "BigBlackMarket catalog price unchanged",
  );

  // Fund for server + power upgrade + backup
  await pool.query(
    `UPDATE player_state SET money = $2 WHERE account_id = $1`,
    [
      accountId,
      FIRST_SERVER_COST + AXIS_UPGRADE_BASE_COST + BACKUP_COST + 500,
    ],
  );

  const hubBefore = await getServerHubStatus(accountId);
  assert(hubBefore.hasServer === false, "no server yet");
  assert(hubBefore.stats.power === 1, "power 1 without server");
  assert(hubBefore.stats.speed === 1, "speed 1 without server");
  assert(hubBefore.stats.security === 1, "security 1 without server");
  assert(hubBefore.memory.cap === MEMORY_CAP_NO_SERVER, "cap 100");
  assert(
    hubBefore.axes.find((a) => a.id === "power")?.nextCost == null,
    "power locked until server",
  );
  // EN UI labels (API ids unchanged)
  for (const axis of hubBefore.axes) {
    assert(
      axis.label === SERVER_AXIS_LABELS[axis.id],
      `${axis.id} label ${axis.label}`,
    );
  }
  assert(SERVER_AXIS_LABELS.memory === "Disk", "Disk label");
  assert(SERVER_AXIS_LABELS.power === "CPU", "CPU label");
  assert(SERVER_AXIS_LABELS.speed === "Bandwidth", "Bandwidth label");
  assert(SERVER_AXIS_LABELS.security === "Firewall", "Firewall label");
  const axisBlurbs: Record<string, string> = {
    memory: "Hold more data.",
    power: "Higher chance to succeed on hacks.",
    speed: "Hacks finish faster.",
    security: "Defend against attacks on you.",
    loot: `${SERVER_AXIS_BLURBS.loot} Now ${lootAxisDisplayValue(0)} data per steal.`,
  };
  for (const axis of hubBefore.axes) {
    assert(
      axis.blurb === axisBlurbs[axis.id],
      `${axis.id} blurb player-facing (${axis.blurb})`,
    );
  }

  const bought = await upgradeServerAxis(accountId, "memory");
  assert(bought.paid === FIRST_SERVER_COST, "server cost 1000");
  assert(bought.memoryCap === MEMORY_CAP_FIRST_SERVER, "cap becomes 1000");
  assert(bought.levelAfter === 1, "memory level 1");

  const hubAfter = await getServerHubStatus(accountId);
  assert(hubAfter.hasServer === true, "has server");
  assert(hubAfter.stats.power === 10, "power base 10");
  assert(hubAfter.stats.speed === 10, "speed base 10");
  assert(hubAfter.stats.security === 10, "security base 10");
  assert(hubAfter.memory.cap === MEMORY_CAP_FIRST_SERVER, "cap 1000");
  assert(hubAfter.levels.memoryLevel === 1, "memory L1");
  assert(
    hubAfter.axes.find((a) => a.id === "power")?.nextCost ===
      axisUpgradeCost(0, "power"),
    "power upgrade listed at rounded first price",
  );

  const powered = await upgradeServerAxis(accountId, "power");
  assert(powered.paid === axisUpgradeCost(0, "power"), "power cost rounded list");
  assert(powered.levelAfter === 1, "power L1");
  const hubPower = await getServerHubStatus(accountId);
  assert(Math.abs(hubPower.stats.power - 12) < 1e-9, "power 12 after L1");
  assert(
    hubPower.axes.find((a) => a.id === "power")?.nextCost ===
      axisUpgradeCost(1, "power"),
    "power next cost ×1.82 from level",
  );

  // Power locked path without server — already bought; try speed ok
  const sped = await upgradeServerAxis(accountId, "speed");
  assert(
    sped.paid === axisUpgradeCost(0, "speed"),
    "bandwidth first still rounded list",
  );
  assert(sped.levelAfter === 1, "speed L1");
  const hubSpeed = await getServerHubStatus(accountId);
  assert(
    hubSpeed.axes.find((a) => a.id === "speed")?.nextCost ===
      axisUpgradeCost(1, "speed"),
    "bandwidth next cost ×1.50 from level (no refund / recompute)",
  );
  assert(
    hubSpeed.axes.find((a) => a.id === "speed")?.nextCost ===
      axisUpgradeCost(1, "speed"),
    "bandwidth L1→2 rounded list",
  );

  // Memory full blocks steal / backup / buy
  const client = await pool.connect();
  try {
    await setMemoryUsedForTests(client, accountId, MEMORY_CAP_FIRST_SERVER);
  } finally {
    client.release();
  }

  let stealBlocked = false;
  try {
    await attemptStealData(accountId, "npc-1");
  } catch (err) {
    stealBlocked =
      err instanceof Error &&
      "code" in err &&
      (err as { code: string }).code === "MEMORY_FULL";
  }
  assert(stealBlocked, "steal-data blocked when memory full");

  let backupBlocked = false;
  try {
    await createBackup(accountId);
  } catch (err) {
    backupBlocked =
      err instanceof Error &&
      "code" in err &&
      (err as { code: string }).code === "MEMORY_FULL";
  }
  assert(backupBlocked, "backup blocked when memory full");

  let buyBlocked = false;
  try {
    await attemptBuyData(accountId, { listingId: "stub" });
  } catch (err) {
    buyBlocked =
      err instanceof Error &&
      "code" in err &&
      (err as { code: string }).code === "MEMORY_FULL";
  }
  assert(buyBlocked, "buy-data blocked when memory full");

  // Free one slot → backup works
  const client2 = await pool.connect();
  try {
    await setMemoryUsedForTests(client2, accountId, MEMORY_CAP_FIRST_SERVER - 1);
  } finally {
    client2.release();
  }

  const firstBackup = await createBackup(accountId);
  assert(firstBackup.paid === 0, "first Backup is free");
  assert(
    firstBackup.memoryUsedSnapshot === MEMORY_CAP_FIRST_SERVER - 1,
    "snapshot records used",
  );

  await pool.query(
    `UPDATE player_state SET money = money + $2 WHERE account_id = $1`,
    [accountId, BACKUP_COST],
  );
  const secondBackup = await createBackup(accountId);
  assert(secondBackup.paid === BACKUP_COST, "later Backup still costs 10000");

  // Steal starts a real job when H4CK is installed; buy needs a real listing id
  const stealOk = await attemptStealData(accountId, "npc-cafe-wifi");
  assert(stealOk.ok === true, "steal starts when memory free");
  assert(typeof stealOk.jobId === "string", "steal returns job id");
  let buyNeedsListing = false;
  try {
    await attemptBuyData(accountId);
  } catch (err) {
    buyNeedsListing =
      err instanceof Error && err.message.includes("listingId is required");
  }
  assert(buyNeedsListing, "buy requires listingId");

  // Accountant discount sanity (shared helper)
  assert(
    purchasePrice(FIRST_SERVER_COST, true) ===
      Math.floor(FIRST_SERVER_COST * 0.97),
    "accountant −3%",
  );

  await pool.query(
    `UPDATE player_state SET power_level = 9, money = money + 100000000
     WHERE account_id = $1`,
    [accountId],
  );
  let missingPart = false;
  try {
    await upgradeServerAxis(accountId, "power");
  } catch (err) {
    missingPart =
      err instanceof Error && /part|component|processor/i.test(err.message);
  }
  assert(missingPart, "CPU level 10 needs a processor");
  const grantClient = await pool.connect();
  try {
    await grantClient.query("BEGIN");
    await grantInventoryComponent(grantClient, accountId, "processor", 1);
    await grantClient.query("COMMIT");
  } catch (err) {
    await grantClient.query("ROLLBACK");
    throw err;
  } finally {
    grantClient.release();
  }
  const withPart = await upgradeServerAxis(accountId, "power");
  assert(withPart.levelAfter === 10, "CPU reaches 10 with a processor");
  const leftover = await pool.query<{ n: string }>(
    `SELECT COUNT(*)::text AS n FROM inventory_components
     WHERE account_id = $1 AND status = 'held'`,
    [accountId],
  );
  assert(leftover.rows[0]?.n === "0", "the processor is consumed");

  await pool.query(`DELETE FROM accounts WHERE id = $1`, [accountId]);

  console.log("SMOKE OK: store + serverhub four axes + memory gates");
  console.log(
    JSON.stringify(
      {
        firstServer: FIRST_SERVER_COST,
        axisFirst: AXIS_UPGRADE_BASE_COST,
        backup: BACKUP_COST,
        serverHub: SERVERHUB_PRICE,
        entrepeniour: ENTREPENIOUR_PRICE,
        globalNews23: GLOBALNEWS23_PRICE,
        bigBlackMarket: BIG_BLACK_MARKET_PRICE,
        capNoServer: MEMORY_CAP_NO_SERVER,
        capServer: MEMORY_CAP_FIRST_SERVER,
        peerSuccess: peer,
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

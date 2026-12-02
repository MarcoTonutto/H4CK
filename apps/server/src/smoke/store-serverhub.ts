/**
 * Local smoke for Store + ServerHub + memory gates (no HTTP server required).
 */
import "dotenv/config";
import {
  BACKUP_COST,
  BIG_BLACK_MARKET_PRICE,
  FIRST_SERVER_COST,
  HACK_TIME_NO_SERVER_HOURS,
  HACK_TIME_WITH_SERVER_HOURS,
  MEMORY_CAP_FIRST_SERVER,
  MEMORY_CAP_NO_SERVER,
  purchasePrice,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import { attemptBuyData, attemptStealData } from "../economy/hooks.js";
import { setMemoryUsedForTests } from "../economy/memory.js";
import {
  buyFirstServer,
  createBackup,
  getServerHubStatus,
} from "../economy/serverhub.js";
import {
  getStoreStatus,
  installStoreApp,
  listInstalledAppIds,
} from "../economy/store.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function main() {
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
    }>(`SELECT memory_cap, has_server FROM player_state WHERE account_id = $1`, [
      accountId,
    ]);
    assert(rows[0]!.memory_cap === MEMORY_CAP_NO_SERVER, "default cap 100");
    assert(rows[0]!.has_server === false, "starts without server");
  }

  // Free install ServerHub
  await installStoreApp(accountId, "serverhub");
  await installStoreApp(accountId, "moneybank");
  await installStoreApp(accountId, "workworkwork");
  await installStoreApp(accountId, "h4ck");
  {
    const store = await getStoreStatus(accountId);
    assert(
      store.catalog.every((c) =>
        c.listing.free ? c.installed || c.listing.id === "bigblackmarket" : true,
      ),
      "free core apps installable",
    );
    assert(
      store.installedAppIds.includes("serverhub"),
      "serverhub installed",
    );
  }

  // BigBlackMarket gate: need 100000
  await pool.query(
    `UPDATE player_state SET money = $2 WHERE account_id = $1`,
    [accountId, BIG_BLACK_MARKET_PRICE - 1],
  );
  let bmBlocked = false;
  try {
    await installStoreApp(accountId, "bigblackmarket");
  } catch (err) {
    bmBlocked = err instanceof Error && err.message.includes("Insufficient");
  }
  assert(bmBlocked, "BM install should fail under 100000");

  await pool.query(
    `UPDATE player_state SET money = $2 WHERE account_id = $1`,
    [accountId, BIG_BLACK_MARKET_PRICE],
  );
  const bm = await installStoreApp(accountId, "bigblackmarket");
  assert(bm.paid === BIG_BLACK_MARKET_PRICE, `BM paid ${bm.paid}`);
  assert(bm.balanceAfter === 0, "BM should drain wallet");

  // Fund for server + backup
  await pool.query(
    `UPDATE player_state SET money = $2 WHERE account_id = $1`,
    [accountId, FIRST_SERVER_COST + BACKUP_COST + 500],
  );

  const hubBefore = await getServerHubStatus(accountId);
  assert(hubBefore.hasServer === false, "no server yet");
  assert(
    hubBefore.approxEasyHackHours === HACK_TIME_NO_SERVER_HOURS,
    "8h placeholder without server",
  );
  assert(hubBefore.memory.cap === MEMORY_CAP_NO_SERVER, "cap 100");

  const bought = await buyFirstServer(accountId);
  assert(bought.paid === FIRST_SERVER_COST, "server cost 1000");
  assert(bought.memoryCap === MEMORY_CAP_FIRST_SERVER, "cap becomes 1000");

  const hubAfter = await getServerHubStatus(accountId);
  assert(hubAfter.hasServer === true, "has server");
  assert(
    hubAfter.approxEasyHackHours === HACK_TIME_WITH_SERVER_HOURS,
    "times ÷~3",
  );
  assert(hubAfter.memory.cap === MEMORY_CAP_FIRST_SERVER, "cap 1000");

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

  await pool.query(
    `UPDATE player_state SET money = money + $2 WHERE account_id = $1`,
    [accountId, BACKUP_COST],
  );
  const backup = await createBackup(accountId);
  assert(backup.paid === BACKUP_COST, "backup cost 10000");
  assert(
    backup.memoryUsedSnapshot === MEMORY_CAP_FIRST_SERVER - 1,
    "snapshot records used",
  );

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

  await pool.query(`DELETE FROM accounts WHERE id = $1`, [accountId]);

  console.log("SMOKE OK: store + serverhub + memory gates");
  console.log(
    JSON.stringify(
      {
        firstServer: FIRST_SERVER_COST,
        backup: BACKUP_COST,
        bigBlackMarket: BIG_BLACK_MARKET_PRICE,
        capNoServer: MEMORY_CAP_NO_SERVER,
        capServer: MEMORY_CAP_FIRST_SERVER,
        hoursNoServer: HACK_TIME_NO_SERVER_HOURS,
        hoursWithServer: HACK_TIME_WITH_SERVER_HOURS,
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

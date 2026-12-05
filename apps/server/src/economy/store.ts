import {
  OS_APPS,
  STORE_CATALOG,
  STORE_CATALOG_IDS,
  STORE_CATALOG_LIST,
  purchasePrice,
  type OsAppId,
  type StoreCatalogId,
  type StoreStatusResponse,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { getGlobalClock } from "../clock.js";
import { applyMoneyDelta } from "./ledger.js";
import { moneyLessThan } from "./moneySafe.js";
import { getMemoryStatus } from "./memory.js";
import { assertAccountNotPoliceLocked } from "./police.js";

const PREINSTALLED_APP: OsAppId = "userfaces";

export function isStoreCatalogId(value: string): value is StoreCatalogId {
  return (STORE_CATALOG_IDS as readonly string[]).includes(value);
}

export async function ensurePreinstalledApps(accountId: string): Promise<void> {
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, $2, 0)
     ON CONFLICT DO NOTHING`,
    [accountId, PREINSTALLED_APP],
  );
}

const HOME_ORDER: OsAppId[] = [
  "store",
  "userfaces",
  "moneybank",
  "workworkwork",
  "h4ck",
  "serverhub",
  "bitch",
  "aiagents",
  "bigblackmarket",
  "entrepeniour",
  "globalnews23",
];

export async function listInstalledAppIds(
  accountId: string,
): Promise<OsAppId[]> {
  await ensurePreinstalledApps(accountId);
  const { rows } = await pool.query<{ app_id: string }>(
    `SELECT app_id FROM installed_apps WHERE account_id = $1 ORDER BY installed_at`,
    [accountId],
  );
  const installed = new Set<OsAppId>(["store"]);
  for (const row of rows) {
    if (row.app_id in OS_APPS) {
      installed.add(row.app_id as OsAppId);
    }
  }
  return HOME_ORDER.filter((id) => installed.has(id));
}

export async function isAppInstalled(
  accountId: string,
  appId: OsAppId | StoreCatalogId,
): Promise<boolean> {
  if (appId === "store") return true;
  if (appId === PREINSTALLED_APP) {
    await ensurePreinstalledApps(accountId);
  }
  const { rows } = await pool.query<{ app_id: string }>(
    `SELECT app_id FROM installed_apps WHERE account_id = $1 AND app_id = $2`,
    [accountId, appId],
  );
  return rows.length > 0;
}

async function hasAccountantDiscount(accountId: string): Promise<boolean> {
  const { rows } = await pool.query<{ active_job_id: string | null }>(
    `SELECT active_job_id FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  return rows[0]?.active_job_id === "accountant";
}

export async function getStoreStatus(
  accountId: string,
): Promise<StoreStatusResponse> {
  await ensurePreinstalledApps(accountId);
  const installed = await listInstalledAppIds(accountId);
  const installedSet = new Set(installed);
  const accountantDiscount = await hasAccountantDiscount(accountId);
  const { rows } = await pool.query<{ money: string }>(
    `SELECT money::text FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const money = Number(rows[0]?.money ?? 0);
  const memory = await getMemoryStatus(accountId);
  const clock = getGlobalClock();

  return {
    catalog: STORE_CATALOG_LIST.map((listing) => ({
      listing,
      installed: installedSet.has(listing.id),
      priceNow: purchasePrice(listing.price, accountantDiscount),
    })),
    installedAppIds: installed,
    money,
    accountantDiscount,
    memory,
    gameDayUtc: clock.gameDayUtc,
  };
}

export async function installStoreApp(
  accountId: string,
  appId: StoreCatalogId,
): Promise<{ paid: number; balanceAfter: number }> {
  if (!isStoreCatalogId(appId)) {
    throw Object.assign(new Error("Unknown app"), { statusCode: 400 });
  }

  await assertAccountNotPoliceLocked(accountId);

  const listing = STORE_CATALOG[appId];
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO player_state (account_id) VALUES ($1) ON CONFLICT DO NOTHING`,
      [accountId],
    );
    await client.query(
      `INSERT INTO installed_apps (account_id, app_id, paid_price)
       VALUES ($1, 'userfaces', 0)
       ON CONFLICT DO NOTHING`,
      [accountId],
    );

    const { rows: stateRows } = await client.query<{
      money: string;
      active_job_id: string | null;
    }>(
      `SELECT money::text, active_job_id FROM player_state
       WHERE account_id = $1 FOR UPDATE`,
      [accountId],
    );
    const state = stateRows[0];
    if (!state) {
      throw Object.assign(new Error("Player state missing"), {
        statusCode: 500,
      });
    }

    const { rows: existing } = await client.query(
      `SELECT 1 FROM installed_apps WHERE account_id = $1 AND app_id = $2`,
      [accountId, appId],
    );
    if (existing.length > 0) {
      throw Object.assign(new Error("App already installed"), {
        statusCode: 409,
      });
    }

    const accountantDiscount = state.active_job_id === "accountant";
    const price = purchasePrice(listing.price, accountantDiscount);
    let balanceAfter = Number(state.money);

    if (price > 0) {
      if (moneyLessThan(state.money, price)) {
        throw Object.assign(new Error("Insufficient funds"), {
          statusCode: 400,
        });
      }
      const result = await applyMoneyDelta(
        client,
        accountId,
        -price,
        "store_install",
        `Installed ${listing.name}`,
      );
      balanceAfter = result.balanceAfter;
    }

    await client.query(
      `INSERT INTO installed_apps (account_id, app_id, paid_price)
       VALUES ($1, $2, $3)`,
      [accountId, appId, price],
    );

    await client.query("COMMIT");
    return { paid: price, balanceAfter };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

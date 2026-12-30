import {
  DEFAULT_HOME_APP_ORDER,
  CASYNO_APP_ID,
  OS_APPS,
  STORE_CATALOG,
  STORE_CATALOG_IDS,
  STORE_CATALOG_LIST,
  gamberoTutorialAppUnlocked,
  homeItemKey,
  isGamberoTutorialStoreApp,
  MISSIONS_APP_ID,
  purchasePrice,
  resolveHomeLayout,
  sanitizeHomeLayoutKeys,
  type GamberoOnboardingStep,
  type HomeActiveHackView,
  type HomeLayoutItem,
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

async function loadGamberoOnboardingStep(
  accountId: string,
): Promise<GamberoOnboardingStep | null> {
  const { rows } = await pool.query<{ step: GamberoOnboardingStep }>(
    `SELECT step FROM gambero_onboarding WHERE account_id = $1`,
    [accountId],
  );
  return rows[0]?.step ?? null;
}

const PREINSTALLED_APPS: readonly OsAppId[] = ["userfaces"];

export function isStoreCatalogId(value: string): value is StoreCatalogId {
  return (STORE_CATALOG_IDS as readonly string[]).includes(value);
}

export async function ensurePreinstalledApps(accountId: string): Promise<void> {
  for (const appId of PREINSTALLED_APPS) {
    await pool.query(
      `INSERT INTO installed_apps (account_id, app_id, paid_price)
       VALUES ($1, $2, 0)
       ON CONFLICT DO NOTHING`,
      [accountId, appId],
    );
  }
}

/** Installed apps only (no layout), in default catalog order. */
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
  return DEFAULT_HOME_APP_ORDER.filter((id) => installed.has(id));
}

export async function isAppInstalled(
  accountId: string,
  appId: OsAppId | StoreCatalogId,
): Promise<boolean> {
  if (appId === "store") return true;
  if ((PREINSTALLED_APPS as readonly string[]).includes(appId)) {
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

function parseSavedLayout(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const keys: string[] = [];
  for (const entry of raw) {
    if (typeof entry === "string") keys.push(entry);
  }
  return keys;
}

async function loadSavedHomeLayoutKeys(
  accountId: string,
): Promise<string[] | null> {
  const { rows } = await pool.query<{ home_layout: unknown }>(
    `SELECT home_layout FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  return parseSavedLayout(rows[0]?.home_layout);
}

async function loadActiveHackJobs(
  accountId: string,
  h4ckInstalled: boolean,
): Promise<HomeActiveHackView[]> {
  if (!h4ckInstalled) return [];
  const { rows } = await pool.query<{
    id: string;
    hack_type: string;
    target_label: string;
    started_at: Date;
    ends_at: Date;
  }>(
    `SELECT id::text, hack_type, target_label, started_at, ends_at
     FROM hack_jobs
     WHERE attacker_id = $1 AND status = 'running' AND agent_id IS NULL AND helper_id IS NULL
     ORDER BY started_at ASC, ends_at ASC`,
    [accountId],
  );
  return rows.map((row) => ({
    id: row.id,
    hackType: row.hack_type,
    targetLabel: row.target_label,
    startedAt: row.started_at.toISOString(),
    endsAt: row.ends_at.toISOString(),
  }));
}

export async function getHomeLayout(
  accountId: string,
  installed?: OsAppId[],
): Promise<HomeLayoutItem[]> {
  const apps = installed ?? (await listInstalledAppIds(accountId));
  const saved = await loadSavedHomeLayoutKeys(accountId);
  return resolveHomeLayout(saved, apps);
}

export async function saveHomeLayout(
  accountId: string,
  keys: string[],
): Promise<HomeLayoutItem[]> {
  await ensurePreinstalledApps(accountId);
  const installed = await listInstalledAppIds(accountId);
  const sanitized = sanitizeHomeLayoutKeys(keys, installed);
  await pool.query(
    `INSERT INTO player_state (account_id, home_layout)
     VALUES ($1, $2::jsonb)
     ON CONFLICT (account_id) DO UPDATE
       SET home_layout = EXCLUDED.home_layout,
           updated_at = now()`,
    [accountId, JSON.stringify(sanitized)],
  );
  return resolveHomeLayout(sanitized, installed);
}

export async function getStoreStatus(
  accountId: string,
): Promise<StoreStatusResponse> {
  await ensurePreinstalledApps(accountId);
  const installed = await listInstalledAppIds(accountId);
  const installedSet = new Set(installed);
  const homeLayout = await getHomeLayout(accountId, installed);
  const accountantDiscount = await hasAccountantDiscount(accountId);
  const { rows } = await pool.query<{ money: string }>(
    `SELECT money::text FROM player_state WHERE account_id = $1`,
    [accountId],
  );
  const money = Number(rows[0]?.money ?? 0);
  const memory = await getMemoryStatus(accountId);
  const clock = getGlobalClock();
  const activeHackJobs = await loadActiveHackJobs(
    accountId,
    installedSet.has("h4ck") || installedSet.has("fakenewser"),
  );
  const gamberoStep = await loadGamberoOnboardingStep(accountId);

  // Apps in the order they appear on the home (widgets skipped).
  const installedAppIds = homeLayout
    .filter((item): item is { kind: "app"; id: OsAppId } => item.kind === "app")
    .map((item) => item.id);

  return {
    catalog: STORE_CATALOG_LIST.map((listing) => {
      const installed = installedSet.has(listing.id);
      const unlocked = gamberoTutorialAppUnlocked(gamberoStep, listing.id);
      const missionsLocked =
        (listing.id === MISSIONS_APP_ID || listing.id === CASYNO_APP_ID) &&
        !installed &&
        gamberoStep !== "done";
      const locked =
        (isGamberoTutorialStoreApp(listing.id) && !installed && !unlocked) ||
        missionsLocked;
      const gamberoFree =
        isGamberoTutorialStoreApp(listing.id) && unlocked && !installed;
      return {
        listing,
        installed,
        locked,
        priceNow: gamberoFree
          ? 0
          : purchasePrice(listing.price, accountantDiscount),
      };
    }),
    installedAppIds,
    homeLayout,
    money,
    activeHackJob: activeHackJobs[0] ?? null,
    activeHackJobs,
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
      home_layout: unknown;
    }>(
      `SELECT money::text, active_job_id, home_layout FROM player_state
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
    const { rows: onboardingRows } = await client.query<{
      step: GamberoOnboardingStep;
    }>(`SELECT step FROM gambero_onboarding WHERE account_id = $1`, [
      accountId,
    ]);
    const gamberoStep = onboardingRows[0]?.step ?? null;
    const unlocked = gamberoTutorialAppUnlocked(gamberoStep, appId);
    if (isGamberoTutorialStoreApp(appId) && !unlocked) {
      throw Object.assign(
        new Error("Locked until Gambero unlocks this app"),
        { statusCode: 403, code: "GAMBERO_APP_LOCKED" },
      );
    }
    if (appId === MISSIONS_APP_ID && gamberoStep !== "done") {
      throw Object.assign(
        new Error("Locked until Gambero unlocks this app"),
        { statusCode: 403, code: "GAMBERO_APP_LOCKED" },
      );
    }
    if (appId === CASYNO_APP_ID && gamberoStep !== "done") {
      throw Object.assign(
        new Error("Finish the Gambero tutorial to get Casyno"),
        { statusCode: 403, code: "GAMBERO_APP_LOCKED" },
      );
    }
    const gamberoFree = isGamberoTutorialStoreApp(appId) && unlocked;
    const price = gamberoFree
      ? 0
      : purchasePrice(listing.price, accountantDiscount);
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

    // Persist append of newly unlocked app/widget when the player already
    // has a saved layout (resolveHomeLayout puts unknowns at the end).
    const saved = parseSavedLayout(state.home_layout);
    if (saved) {
      const { rows: appRows } = await client.query<{ app_id: string }>(
        `SELECT app_id FROM installed_apps WHERE account_id = $1`,
        [accountId],
      );
      const installedSet = new Set<OsAppId>(["store"]);
      for (const row of appRows) {
        if (row.app_id in OS_APPS) installedSet.add(row.app_id as OsAppId);
      }
      const installedList = DEFAULT_HOME_APP_ORDER.filter((id) =>
        installedSet.has(id),
      );
      const keys = resolveHomeLayout(saved, installedList).map(homeItemKey);
      await client.query(
        `UPDATE player_state
         SET home_layout = $2::jsonb, updated_at = now()
         WHERE account_id = $1`,
        [accountId, JSON.stringify(keys)],
      );
    }

    await client.query("COMMIT");
    return { paid: price, balanceAfter };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

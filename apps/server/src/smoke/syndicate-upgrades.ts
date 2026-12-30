/**
 * Syndicate upgrades: leader buys Combined Odds from vault; member cannot;
 * discount stacks with Accountant under 15% cap; success bonus applies.
 */
import "dotenv/config";
import {
  ACCOUNTANT_PURCHASE_DISCOUNT,
  SYNDICATE_COORDINATOR_PRICE,
  SYNDICATE_CREATE_COST,
  SYNDICATE_DISCOUNT_CAP,
  SYNDICATE_UPGRADE_COMBAT_BASE_COST,
  purchasePrice,
  syndicateDiscountFraction,
  syndicateSuccessChanceBonus,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import { installStoreApp } from "../economy/store.js";
import {
  createSyndicate,
  depositToSyndicateVault,
  getSyndicateStatus,
  inviteToSyndicate,
  acceptSyndicateInvite,
} from "../economy/syndicate.js";
import { buySyndicateUpgrade } from "../economy/syndicateUpgrades.js";
import { upsertMyProfile } from "../social/profile.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function makeAccount(tag: string): Promise<string> {
  const stamp = `${Date.now()}`.slice(-8);
  const email = `smoke-sup-${tag}-${stamp}@example.com`;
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
  await upsertMyProfile(id, `Sup${tag}${stamp}`.slice(0, 24));
  await pool.query(
    `UPDATE player_state SET money = $2 WHERE account_id = $1`,
    [
      id,
      SYNDICATE_COORDINATOR_PRICE +
        SYNDICATE_CREATE_COST +
        SYNDICATE_UPGRADE_COMBAT_BASE_COST +
        50_000,
    ],
  );
  await installStoreApp(id, "syndicatecoordinator");
  return id;
}

async function main() {
  assert(SYNDICATE_DISCOUNT_CAP === 0.15, "discount cap 15%");
  assert(
    purchasePrice(10_000, true, 0.2) ===
      Math.floor(10_000 * (1 - SYNDICATE_DISCOUNT_CAP)),
    "cap binds over accountant+syndicate",
  );
  assert(
    purchasePrice(10_000, true, 0.02) ===
      Math.floor(
        10_000 * (1 - (ACCOUNTANT_PURCHASE_DISCOUNT + 0.02)),
      ),
    "accountant + syndicate stacks under cap",
  );
  assert(syndicateSuccessChanceBonus(1) === 0.01, "+1pp per Combined Odds");
  assert(syndicateDiscountFraction(1) === 0.02, "-2% per discount level");

  const leader = await makeAccount("L");
  const member = await makeAccount("M");
  const stamp = `${Date.now()}`.slice(-6);
  await createSyndicate(leader, `Up ${stamp}`);
  const nick = (
    await pool.query<{ nick: string }>(
      `SELECT nick FROM userfaces_profiles WHERE account_id = $1`,
      [member],
    )
  ).rows[0]!.nick;
  await inviteToSyndicate(leader, nick);
  const invite = (await getSyndicateStatus(member)).pendingInvite!;
  await acceptSyndicateInvite(member, invite.id);

  await depositToSyndicateVault(leader, SYNDICATE_UPGRADE_COMBAT_BASE_COST);

  const syndicateId = (await getSyndicateStatus(leader)).syndicate!.id;
  await pool.query(
    `INSERT INTO syndicate_upgrades (syndicate_id, upgrade_id, level)
     VALUES ($1, 'vault_interest', 1), ($1, 'badge_rack', 2)`,
    [syndicateId],
  );
  const listed = (await getSyndicateStatus(leader)).syndicate!.upgrades;
  assert(
    listed.some((u) => u.id === "quiet_channel") &&
      listed.some((u) => u.id === "combined_odds"),
    "available upgrades listed",
  );
  for (const id of [
    "run_fuel",
    "market_bit",
    "pack_subsidy",
    "vault_interest",
    "badge_rack",
  ]) {
    assert(!listed.some((u) => u.id === id), `${id} hidden`);
    let code = "accepted";
    try {
      await buySyndicateUpgrade(leader, id);
    } catch (err) {
      code = String((err as { code?: string }).code);
    }
    assert(code === "UPGRADE_UNAVAILABLE", `${id} refused`);
  }
  assert(
    (await getSyndicateStatus(leader)).syndicate!.vaultMoney ===
      SYNDICATE_UPGRADE_COMBAT_BASE_COST,
    "refused upgrades leave the vault unchanged",
  );
  const { rows: kept } = await pool.query<{
    upgrade_id: string;
    level: number;
  }>(
    `SELECT upgrade_id, level FROM syndicate_upgrades
     WHERE syndicate_id = $1 ORDER BY upgrade_id`,
    [syndicateId],
  );
  assert(
    kept.length === 2 &&
      kept[0]!.upgrade_id === "badge_rack" &&
      kept[0]!.level === 2 &&
      kept[1]!.upgrade_id === "vault_interest" &&
      kept[1]!.level === 1,
    "stored levels kept",
  );

  let memberBlocked = false;
  try {
    await buySyndicateUpgrade(member, "combined_odds");
  } catch (err: unknown) {
    memberBlocked =
      err instanceof Error &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code: string }).code === "SYNDICATE_FORBIDDEN";
  }
  assert(memberBlocked, "only leader buys upgrades");

  const bought = await buySyndicateUpgrade(leader, "combined_odds");
  const odds = bought.syndicate!.upgrades.find((u) => u.id === "combined_odds");
  assert(odds?.level === 1, "Combined Odds level 1");
  assert(bought.syndicate!.vaultMoney === 0, "vault spent");

  let poor = false;
  let poorCode = "";
  try {
    await buySyndicateUpgrade(leader, "combined_odds");
  } catch (err: unknown) {
    poorCode =
      err && typeof err === "object" && "code" in err
        ? String((err as { code: string }).code)
        : err instanceof Error
          ? err.message
          : "unknown";
    poor =
      poorCode === "INSUFFICIENT_VAULT" ||
      poorCode.toLowerCase().includes("vault") ||
      poorCode.toLowerCase().includes("negative") ||
      poorCode.toLowerCase().includes("insufficient");
  }
  assert(poor, `second level needs more vault (got ${poorCode})`);

  console.log("SMOKE OK: syndicate-upgrades");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });

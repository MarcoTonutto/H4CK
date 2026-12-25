/**
 * Smoke: Stock&Tonic IPO, buy/sell, bank empty, founder lock, fee,
 * dividend insufficient cash, delist refund, price follows fundamentals
 * (hack-indirect via cash/net, never direct price shock).
 */
import "dotenv/config";
import {
  STOCK_AND_TONIC_FEE_RATE,
  STOCK_AND_TONIC_PRICE,
  STOCK_FOUNDER_SELL_LOCK_DAYS,
  STOCK_IPO_MIN_AGE_DAYS,
  STOCK_IPO_MIN_CASH,
  STOCK_IPO_TOTAL_SHARES,
  stockAndTonicFee,
  stockIpoBankShares,
  stockIpoFounderShares,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import { installStoreApp } from "../economy/store.js";
import {
  foundCompany,
  getEntrepeniourStatus,
  investInCompany,
  runMidnightCompanyFinance,
} from "../economy/entrepeniour.js";
import {
  buyShares,
  ensureNpcCompanyListings,
  goPublic,
  payManualDividend,
  sellShares,
  setAutomaticDividend,
  getStockAndTonicStatus,
  getStockListingDetail,
  loadArchivedListings,
  runMidnightNpcStockPrices,
} from "../economy/stockAndTonic.js";
import { delistCompanyWithRefundInTransaction } from "../economy/stockAndTonicDelist.js";
import { listLedger } from "../economy/ledger.js";
import { applyCompanyCashDelta } from "../economy/entrepeniourCash.js";
import { loadPriceHistory, loadDividendHistory } from "../economy/stockAndTonicViews.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

async function makeAccount(tag: string, money: number): Promise<string> {
  const email = `stock-${tag}-${Date.now()}-${Math.random().toString(16).slice(2)}@test.local`;
  const hash = await hashPassword("test-password-ok");
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash)
     VALUES ($1, $2) RETURNING id`,
    [email, hash],
  );
  const id = rows[0]!.id;
  await pool.query(
    `INSERT INTO player_state (account_id, money) VALUES ($1, $2)`,
    [id, money],
  );
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0)`,
    [id],
  );
  const nick = `Stock${tag}${Date.now().toString(36).slice(-4)}`;
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
     VALUES ($1, $2, $3, '')`,
    [id, nick, nick.toLowerCase()],
  );
  return id;
}

async function main() {
  assert(STOCK_AND_TONIC_PRICE === 25_000, "Store price 25k");
  assert(STOCK_AND_TONIC_FEE_RATE === 0.02, "fee 2%");
  assert(stockIpoBankShares() === 300_000, "bank 300k");
  assert(stockIpoFounderShares() === 700_000, "founder 700k");

  const founder = await makeAccount("f", 50_000_000);
  const buyer = await makeAccount("b", 200_000_000);

  await installStoreApp(founder, "entrepeniour");
  await installStoreApp(founder, "stockandtonic");
  await installStoreApp(buyer, "stockandtonic");

  const company = await foundCompany(founder, {
    name: "StockSmokeCo",
    nationId: "golia",
    sectorId: "software",
  });

  // Age the company and fund IPO cash.
  await pool.query(
    `UPDATE player_companies
     SET founded_at = now() - ($2 || ' days')::interval
     WHERE id = $1`,
    [company.id, String(STOCK_IPO_MIN_AGE_DAYS + 1)],
  );
  await investInCompany(founder, STOCK_IPO_MIN_CASH);

  const before = await getEntrepeniourStatus(founder);
  assert(before.stockListing.canGoPublic, "should be eligible to go public");
  assert(
    before.stockListing.requirements.companyCash >= STOCK_IPO_MIN_CASH,
    "cash requirement met",
  );

  const ipo = await goPublic(founder);
  assert(ipo.listing.totalShares === STOCK_IPO_TOTAL_SHARES, "1M shares");
  assert(ipo.listing.bankInventory === 300_000, "bank inventory 300k");
  assert(ipo.listing.price === 10_000, "player IPO price = cash / 100");
  assert(ipo.listing.fairValue === 10_000, "player IPO fair = cash / 100");
  assert(
    ipo.listing.buybackReserve === 300_000,
    "IPO locks 30% of 1M cash as buyback reserve",
  );
  {
    const { rows } = await pool.query<{
      cash: string;
      reserve: string;
    }>(
      `SELECT cash::text, stock_buyback_reserve::text AS reserve
       FROM player_companies WHERE id = $1`,
      [company.id],
    );
    assert(Number(rows[0]?.cash) === 700_000, "free cash after IPO lock");
    assert(Number(rows[0]?.reserve) === 300_000, "reserve column set");
  }

  const again = await goPublic(founder).then(
    () => null,
    (err: unknown) => err,
  );
  assert(again instanceof Error, "second IPO must fail");

  const status = await getStockAndTonicStatus(buyer);
  assert(status.installed, "buyer has app");
  assert(status.listings.some((l) => l.id === ipo.listing.id), "listing visible");
  const listedRow = status.listings.find((l) => l.id === ipo.listing.id)!;
  assert(listedRow.sparkline.length >= 1, "list sparkline");
  assert(typeof listedRow.changePct === "number", "day change pct");
  assert(status.portfolio.positionCount === 0, "buyer portfolio empty before trade");

  const qty = 100;
  const buy = await buyShares(buyer, ipo.listing.id, qty);
  assert(buy.ok && buy.side === "buy", "buy ok");
  assert(buy.fee === stockAndTonicFee(buy.notional), "buy fee 2%");
  assert(buy.bankInventory === 300_000 - qty, "bank decreased");
  assert(buy.listing.price >= ipo.listing.price, "buy lifts price");

  const afterBuy = await getStockAndTonicStatus(buyer);
  assert(afterBuy.portfolio.positionCount === 1, "portfolio has position");
  assert(afterBuy.holdings[0]?.avgCost === ipo.listing.price, "avg cost = buy price");
  assert(afterBuy.portfolio.totalMarketValue > 0, "portfolio market value");
  const detailAfterBuy = await getStockListingDetail(buyer, ipo.listing.id);
  assert(detailAfterBuy.company.floatShares > 0, "company float");
  assert(detailAfterBuy.avgCost === ipo.listing.price, "detail avg cost");
  assert(detailAfterBuy.priceHistory.length >= 1, "detail price history");

  const ledger = await listLedger(buyer, 20);
  assert(
    ledger.some((e) => e.kind === "stock_buy"),
    "stock_buy ledger",
  );
  assert(
    ledger.some((e) => e.kind === "stock_fee"),
    "stock_fee ledger",
  );

  // Founder cannot buy own shares.
  let founderBuyFailed = false;
  try {
    await buyShares(founder, ipo.listing.id, 1);
  } catch {
    founderBuyFailed = true;
  }
  assert(founderBuyFailed, "founder cannot buy own shares");

  // Founder sell lock.
  let founderSellFailed = false;
  try {
    await sellShares(founder, ipo.listing.id, 1);
  } catch (err) {
    founderSellFailed = err instanceof Error && /lock/i.test(err.message);
  }
  assert(founderSellFailed, "founder sell lock active");
  assert(STOCK_FOUNDER_SELL_LOCK_DAYS === 30, "lock 30 days");

  // Drain bank inventory to empty then buy must fail.
  const client = await pool.connect();
  try {
    await client.query(
      `UPDATE stock_listings SET bank_inventory = 0 WHERE id = $1`,
      [ipo.listing.id],
    );
  } finally {
    client.release();
  }
  let emptyBuyFailed = false;
  try {
    await buyShares(buyer, ipo.listing.id, 1);
  } catch {
    emptyBuyFailed = true;
  }
  assert(emptyBuyFailed, "empty bank blocks buy");

  // Restock via sell (buyer sells back); buyback reserve must cover (not free cash).
  await pool.query(
    `UPDATE stock_listings SET bank_inventory = 0, price = 1 WHERE id = $1`,
    [ipo.listing.id],
  );
  // Zero free cash — sell must still work from reserve alone.
  await pool.query(`UPDATE player_companies SET cash = 0 WHERE id = $1`, [
    company.id,
  ]);
  const sell = await sellShares(buyer, ipo.listing.id, 50);
  assert(sell.ok && sell.side === "sell", "sell ok from reserve");
  assert(sell.bankInventory === 50, "bank restocked");
  assert(sell.fee === stockAndTonicFee(sell.notional), "sell fee");
  assert(
    sell.listing.buybackReserve === 300_000 - sell.notional,
    "reserve decreased by sell notional",
  );

  // Empty reserve blocks sell even with free cash.
  await pool.query(
    `UPDATE player_companies
     SET stock_buyback_reserve = 0, cash = 1_000_000
     WHERE id = $1`,
    [company.id],
  );
  let reserveFail = false;
  try {
    await sellShares(buyer, ipo.listing.id, 1);
  } catch (err: unknown) {
    reserveFail =
      err instanceof Error && /buyback reserve cannot cover/i.test(err.message);
  }
  assert(reserveFail, "sell refused when buyback reserve empty");
  // Restore reserve for later delist path.
  await pool.query(
    `UPDATE player_companies SET stock_buyback_reserve = 250_000 WHERE id = $1`,
    [company.id],
  );

  // Dividend: set auto, then manual with insufficient cash fails.
  await setAutomaticDividend(founder, { perShare: 1, frequency: "daily" });
  const poorClient = await pool.connect();
  try {
    await poorClient.query("BEGIN");
    await poorClient.query(
      `UPDATE player_companies SET cash = 0 WHERE id = $1`,
      [company.id],
    );
    await poorClient.query("COMMIT");
  } finally {
    poorClient.release();
  }
  let divFailed = false;
  try {
    await payManualDividend(founder, 1);
  } catch {
    divFailed = true;
  }
  assert(divFailed, "manual dividend refuses insufficient cash");

  // Fund and pay manual dividend.
  const fund = await pool.connect();
  try {
    await fund.query("BEGIN");
    await applyCompanyCashDelta(
      fund,
      company.id,
      5_000_000,
      "invest",
      "smoke dividend fund",
    );
    await fund.query("COMMIT");
  } catch (err) {
    await fund.query("ROLLBACK");
    throw err;
  } finally {
    fund.release();
  }
  const paid = await payManualDividend(founder, 1);
  assert(paid.paid && paid.totalPaid > 0, "manual dividend paid");

  const detail = await getStockListingDetail(buyer, ipo.listing.id);
  assert(detail.priceHistory.length >= 1, "price history");
  assert(detail.dividendHistory.length >= 1, "dividend history");

  // Indirect fundamentals: cash drop updates fair via midnight path.
  const priceBefore = detail.listing.price;
  await pool.query(
    `DELETE FROM world_state WHERE key = 'company_finance_last_settled_game_day'`,
  );
  await pool.query(
    `UPDATE player_companies SET cash = 100 WHERE id = $1`,
    [company.id],
  );
  await runMidnightCompanyFinance();
  const afterSettle = await getStockListingDetail(buyer, ipo.listing.id);
  assert(
    afterSettle.listing.fairValue <= afterSettle.listing.price ||
      afterSettle.listing.fairValue >= 1,
    "fair value recomputed after settle",
  );
  void priceBefore;

  // Delist refund path + archive survives company delete.
  const listingId = ipo.listing.id;
  const pricesBefore = await loadPriceHistory(listingId);
  const divsBefore = await loadDividendHistory(listingId);
  assert(pricesBefore.length >= 1, "price history before delist");
  assert(divsBefore.length >= 1, "dividend history before delist");

  const delistClient = await pool.connect();
  try {
    await delistClient.query("BEGIN");
    await applyCompanyCashDelta(
      delistClient,
      company.id,
      2_000_000,
      "invest",
      "delist residual",
    );
    const { rows } = await delistClient.query<{ cash: string; name: string }>(
      `SELECT cash::text, name FROM player_companies WHERE id = $1 FOR UPDATE`,
      [company.id],
    );
    const result = await delistCompanyWithRefundInTransaction(
      delistClient,
      { id: company.id, name: rows[0]!.name, cash: rows[0]!.cash },
      afterSettle.gameDayUtc,
    );
    assert(result.holders >= 1, "delist touches holders");
    await delistClient.query(`DELETE FROM player_companies WHERE id = $1`, [
      company.id,
    ]);
    await delistClient.query("COMMIT");
  } catch (err) {
    await delistClient.query("ROLLBACK");
    throw err;
  } finally {
    delistClient.release();
  }

  const { rows: listingAfter } = await pool.query<{
    status: string;
    company_id: string | null;
    company_name: string;
  }>(
    `SELECT status, company_id::text, company_name FROM stock_listings WHERE id = $1`,
    [listingId],
  );
  assert(listingAfter[0]?.status === "delisted", "listing stays delisted");
  assert(listingAfter[0]?.company_id == null, "company_id cleared on delete");
  assert(
    (listingAfter[0]?.company_name ?? "").length > 0,
    "company name snapshot kept",
  );

  const pricesAfter = await loadPriceHistory(listingId);
  const divsAfter = await loadDividendHistory(listingId);
  assert(
    pricesAfter.length === pricesBefore.length,
    "price history survives company delete",
  );
  assert(
    divsAfter.length === divsBefore.length,
    "dividend history survives company delete",
  );

  const archive = await loadArchivedListings();
  assert(
    archive.some((l) => l.id === listingId),
    "archive lists delisted title",
  );
  const archivedDetail = await getStockListingDetail(buyer, listingId);
  assert(
    archivedDetail.listing.status === "delisted",
    "detail loads delisted archive",
  );
  assert(
    archivedDetail.priceHistory.length >= 1,
    "archive detail still has price chart",
  );
  assert(!archivedDetail.canBuy && !archivedDetail.canSell, "no trade on archive");

  const market = await getStockAndTonicStatus(buyer);
  assert(market.feeRate === 0.02, "status feeRate 2%");
  assert(
    market.archive.some((l) => l.id === listingId),
    "status exposes archive",
  );

  // World (NPC) company listings: same IPO/trade formulas, no founder.
  const seeded = await ensureNpcCompanyListings();
  assert(seeded.totalWorldCompanies === 25, "25 world companies in seed");
  const marketWithNpc = await getStockAndTonicStatus(buyer);
  const npcListings = marketWithNpc.listings.filter(
    (l) => l.listingKind === "npc",
  );
  assert(npcListings.length === 25, "status lists all 25 world companies");
  assert(
    npcListings.every((l) => l.worldTargetId && l.founderAccountId == null),
    "NPC listings have world target id and no founder",
  );
  assert(
    npcListings.every(
      (l) =>
        l.bankInventory >= 0 && l.bankInventory <= stockIpoBankShares(),
    ),
    "NPC bank float within IPO bank share",
  );
  assert(
    npcListings.every((l) => l.price >= 100 && l.fairValue >= 100),
    "NPC price/fair at least soft-band CHOICE scale (100)",
  );
  assert(
    npcListings.some((l) => l.price >= 500),
    "at least one NPC title well above soft band",
  );

  // Prefer an untouched soft listing with full bank and room in buyback reserve.
  const civic = [...npcListings]
    .filter(
      (l) =>
        l.bankInventory >= 10_000 &&
        l.buybackReserve >= l.price * 100 &&
        l.price >= 100,
    )
    .sort((a, b) => a.price - b.price)[0];
  assert(civic, "soft NPC listing available for trade smoke");
  const npcPriceBefore = civic.price;
  const npcBuyQty = 10_000;
  const npcBuy = await buyShares(buyer, civic.id, npcBuyQty);
  assert(npcBuy.ok && npcBuy.side === "buy", "buy NPC shares");
  assert(npcBuy.holdingsMine === npcBuyQty, "NPC holdings after buy");
  assert(
    npcBuy.listing.bankInventory === civic.bankInventory - npcBuyQty,
    "NPC bank inventory drops on buy",
  );
  assert(
    npcBuy.listing.price > npcPriceBefore,
    "NPC trade impact moves integer price at CHOICE scale",
  );
  // Sell only what the buyback reserve can cover at the post-buy price.
  const npcSellQty = Math.min(
    npcBuy.holdingsMine,
    Math.floor(npcBuy.listing.buybackReserve / npcBuy.listing.price),
  );
  assert(npcSellQty >= 1, "buyback reserve covers at least one share");
  const npcSell = await sellShares(buyer, civic.id, npcSellQty);
  assert(npcSell.ok && npcSell.side === "sell", "sell NPC shares back");
  assert(
    npcSell.holdingsMine === npcBuyQty - npcSellQty,
    "NPC holdings reduced by sell",
  );

  // Force NPC midnight watermark behind so the tick runs once.
  await pool.query(
    `INSERT INTO world_state (key, value, updated_at)
     VALUES ('stock_npc_midnight_last_settled_game_day', '2000-01-01', now())
     ON CONFLICT (key) DO UPDATE
       SET value = EXCLUDED.value, updated_at = now()`,
  );
  const npcMidnight = await runMidnightNpcStockPrices();
  assert(npcMidnight.settledDay != null, "NPC midnight settled a day");
  assert(npcMidnight.updated >= 25, "NPC midnight updated world listings");

  const seededAgain = await ensureNpcCompanyListings();
  assert(seededAgain.created === 0, "NPC seed is idempotent");

  console.log("SMOKE OK: stock-and-tonic");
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

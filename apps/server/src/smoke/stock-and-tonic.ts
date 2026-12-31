/**
 * Smoke: Stock&Tonic IPO, buy/sell paid by company cash, bank empty, founder
 * lock, fee, dividend insufficient cash, delist refund, price follows fundamentals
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
  STOCK_MAX_TRADE_QTY,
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

async function companyCash(companyId: string): Promise<number> {
  const { rows } = await pool.query<{ cash: string }>(
    `SELECT cash::text FROM player_companies WHERE id = $1`,
    [companyId],
  );
  return Number(rows[0]!.cash);
}

async function setCompanyCash(companyId: string, cash: number): Promise<void> {
  await pool.query(`UPDATE player_companies SET cash = $2 WHERE id = $1`, [
    companyId,
    cash,
  ]);
}

/** Money, holdings, bank inventory and price that a refused sale must not move. */
async function tradeSnapshot(accountId: string, listingId: string) {
  const { rows } = await pool.query(
    `SELECT ps.money::text, sh.shares::text, sl.bank_inventory::text,
            sl.price::text, sl.npc_free_cash::text,
            (SELECT COUNT(*) FROM stock_trades WHERE listing_id = sl.id)::text
              AS trades
     FROM stock_listings sl
     JOIN stock_holdings sh ON sh.listing_id = sl.id AND sh.account_id = $1
     JOIN player_state ps ON ps.account_id = $1
     WHERE sl.id = $2`,
    [accountId, listingId],
  );
  return JSON.stringify(rows[0]);
}

async function refusal(promise: Promise<unknown>): Promise<string> {
  return promise.then(
    () => "",
    (err: unknown) => (err instanceof Error ? err.message : String(err)),
  );
}

async function main() {
  assert(STOCK_AND_TONIC_PRICE === 25_000, "Store price 25k");
  assert(STOCK_AND_TONIC_FEE_RATE === 0.02, "fee 2%");
  assert(stockIpoBankShares() === 300_000, "bank 300k");
  assert(stockIpoFounderShares() === 700_000, "founder 700k");

  const founder = await makeAccount("f", 200_000_000);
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
  const ipoCash = 100_000_000;
  await investInCompany(founder, ipoCash);

  const before = await getEntrepeniourStatus(founder);
  assert(before.stockListing.canGoPublic, "should be eligible to go public");
  assert(
    before.stockListing.requirements.companyCash >= STOCK_IPO_MIN_CASH,
    "cash requirement met",
  );

  const ipo = await goPublic(founder);
  assert(ipo.listing.totalShares === STOCK_IPO_TOTAL_SHARES, "1M shares");
  assert(ipo.listing.bankInventory === 300_000, "bank inventory 300k");
  assert(ipo.listing.price === 100, "player IPO price = cash / 1 000 000");
  assert(ipo.listing.fairValue === 100, "player IPO fair = cash / 1 000 000");
  assert(
    (await companyCash(company.id)) === ipoCash,
    "company keeps all its cash at IPO",
  );
  {
    const { rows } = await pool.query<{ reserve: string }>(
      `SELECT stock_buyback_reserve::text AS reserve
       FROM player_companies WHERE id = $1`,
      [company.id],
    );
    assert(Number(rows[0]?.reserve) === 0, "no buyback reserve at IPO");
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
  assert(
    (await companyCash(company.id)) === ipoCash + buy.notional,
    "buy notional goes into company cash",
  );

  const afterBuy = await getStockAndTonicStatus(buyer);
  assert(afterBuy.portfolio.positionCount === 1, "portfolio has position");
  assert(afterBuy.holdings[0]?.avgCost === ipo.listing.price, "avg cost = buy price");
  assert(afterBuy.portfolio.totalMarketValue > 0, "portfolio market value");
  const detailAfterBuy = await getStockListingDetail(buyer, ipo.listing.id);
  assert(detailAfterBuy.company.floatShares > 0, "company float");
  assert(detailAfterBuy.avgCost === ipo.listing.price, "detail avg cost");
  assert(detailAfterBuy.priceHistory.length >= 1, "detail price history");
  assert(
    detailAfterBuy.sharesTradedToday === qty,
    "buy counts toward today's shares",
  );
  assert(
    detailAfterBuy.sharesRemainingToday === STOCK_MAX_TRADE_QTY - qty,
    "remaining today after first buy",
  );
  assert(
    detailAfterBuy.maxBuyQty ===
      Math.min(detailAfterBuy.listing.bankInventory, detailAfterBuy.sharesRemainingToday),
    "max buy follows bank and remaining today",
  );
  assert(
    /49\.900 more shares/.test(
      await refusal(buyShares(buyer, ipo.listing.id, STOCK_MAX_TRADE_QTY - qty + 1)),
    ),
    "order above remaining today is refused with remaining",
  );
  const afterOverDaily = await getStockListingDetail(buyer, ipo.listing.id);
  assert(
    afterOverDaily.sharesTradedToday === qty,
    "refused over-daily buy changes nothing",
  );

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

  // Cash for 49 shares and a bit: selling 50 is refused in full.
  await pool.query(
    `UPDATE stock_listings SET bank_inventory = 0, price = 100 WHERE id = $1`,
    [ipo.listing.id],
  );
  await setCompanyCash(company.id, 4_999);
  const shortDetail = await getStockListingDetail(buyer, ipo.listing.id);
  assert(shortDetail.company.freeCash === 4_999, "detail shows company cash");
  assert(shortDetail.cashCoveredShares === 49, "cash covers 49 shares");
  assert(shortDetail.maxSellQty === 49, "max sellable follows cash");
  const beforeRefused = await tradeSnapshot(buyer, ipo.listing.id);
  assert(
    /covers only 49 shares/.test(
      await refusal(sellShares(buyer, ipo.listing.id, 50)),
    ),
    "sell above cash is refused",
  );
  assert(
    (await tradeSnapshot(buyer, ipo.listing.id)) === beforeRefused &&
      (await companyCash(company.id)) === 4_999,
    "refused sale changes nothing",
  );

  const moneyBeforeSell = (await getStockAndTonicStatus(buyer)).money;
  const sell = await sellShares(buyer, ipo.listing.id, 49);
  assert(sell.ok && sell.side === "sell", "sell ok from company cash");
  const afterSellDaily = await getStockListingDetail(buyer, ipo.listing.id);
  assert(
    afterSellDaily.sharesTradedToday === qty + 49,
    "sells count with buys toward today's shares",
  );
  assert(
    afterSellDaily.sharesRemainingToday === STOCK_MAX_TRADE_QTY - qty - 49,
    "remaining today after a sell",
  );
  assert(sell.bankInventory === 49, "bank restocked");
  assert(sell.fee === stockAndTonicFee(sell.notional), "sell fee");
  assert(
    sell.moneyAfter === moneyBeforeSell + sell.notional - sell.fee,
    "seller receives notional minus fee",
  );
  assert(sell.listing.fairValue === 1, "fair value uses only the cash left");
  assert(
    (await companyCash(company.id)) === 4_999 - sell.notional,
    "company cash pays the sale",
  );
  {
    const { rows } = await pool.query<{
      amount: string;
      balance_after: string;
    }>(
      `SELECT amount::text, balance_after::text FROM company_cash_ledger
       WHERE company_id = $1 AND kind = 'stock_buyback'`,
      [company.id],
    );
    assert(
      rows.length === 1 &&
        Number(rows[0]!.amount) === -sell.notional &&
        Number(rows[0]!.balance_after) === 4_999 - sell.notional,
      "buyback ledger row",
    );
  }

  // No cash, or a company already in red: nothing can be sold.
  for (const cash of [0, -5_000]) {
    await setCompanyCash(company.id, cash);
    const brokeDetail = await getStockListingDetail(buyer, ipo.listing.id);
    assert(!brokeDetail.canSell, "sell disabled without cash");
    assert(brokeDetail.maxSellQty === 0, "nothing sellable without cash");
    assert(
      /cannot cover any share/.test(
        await refusal(sellShares(buyer, ipo.listing.id, 1)),
      ),
      "sell refused without cash",
    );
    assert((await companyCash(company.id)) === cash, "cash untouched");
  }

  // The founder spends the cash while the sale is in flight: the debit itself
  // re-checks, so the company cannot go below zero.
  await setCompanyCash(company.id, 10_000);
  const beforeRace = await tradeSnapshot(buyer, ipo.listing.id);
  const spender = await pool.connect();
  let raced: Promise<string>;
  try {
    await spender.query("BEGIN");
    await spender.query(`UPDATE player_companies SET cash = 1 WHERE id = $1`, [
      company.id,
    ]);
    raced = refusal(sellShares(buyer, ipo.listing.id, 10));
    await new Promise((resolve) => setTimeout(resolve, 300));
    await spender.query("COMMIT");
  } finally {
    spender.release();
  }
  assert(/cannot cover this sale/.test(await raced), "racing sale refused");
  assert(
    (await tradeSnapshot(buyer, ipo.listing.id)) === beforeRace &&
      (await companyCash(company.id)) === 1,
    "racing sale changes nothing",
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

  // Midnight UTC resets the daily share count for this player and title.
  await pool.query(
    `UPDATE stock_trades
     SET created_at = created_at - interval '1 day'
     WHERE listing_id = $1 AND account_id = $2`,
    [ipo.listing.id, buyer],
  );
  const afterMidnight = await getStockListingDetail(buyer, ipo.listing.id);
  assert(afterMidnight.sharesTradedToday === 0, "midnight resets traded today");
  assert(
    afterMidnight.sharesRemainingToday === STOCK_MAX_TRADE_QTY,
    "midnight restores the daily share cap",
  );
  await pool.query(
    `UPDATE stock_trades
     SET created_at = now()
     WHERE listing_id = $1 AND account_id = $2`,
    [ipo.listing.id, buyer],
  );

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
    afterSettle.listing.fairValue < 100,
    "fair value recomputed from the cash left",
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
    const residual = Number(rows[0]!.cash);
    const perShare = Math.floor(residual / STOCK_IPO_TOTAL_SHARES);
    assert(
      perShare >= 1 && result.refunded > 0 && result.refunded <= residual,
      "delist refunds from company cash",
    );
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
    npcListings.every((l) => l.price <= 200 && l.fairValue <= 200),
    "NPC price/fair on the cash / 1 000 000 scale",
  );
  {
    const { rows } = await pool.query<{ n: string }>(
      `SELECT COUNT(*)::text AS n FROM stock_listings
       WHERE npc_buyback_reserve <> 0`,
    );
    assert(rows[0]?.n === "0", "no NPC buyback reserve");
  }

  const elite = [...npcListings]
    .filter((l) => l.bankInventory >= 10_000)
    .sort((a, b) => b.price - a.price)[0];
  assert(elite && elite.price >= 1, "elite NPC listing for trade smoke");
  const npcCash = async () =>
    (await getStockListingDetail(buyer, elite.id)).company.freeCash;
  const npcCashBefore = await npcCash();
  const npcBuyQty = 10_000;
  const npcBuy = await buyShares(buyer, elite.id, npcBuyQty);
  assert(npcBuy.ok && npcBuy.side === "buy", "buy NPC shares");
  assert(npcBuy.holdingsMine === npcBuyQty, "NPC holdings after buy");
  const npcAfterBuy = await getStockListingDetail(buyer, elite.id);
  assert(
    npcAfterBuy.sharesTradedToday === npcBuyQty,
    "world company buy counts toward today's shares",
  );
  assert(
    npcAfterBuy.sharesRemainingToday === STOCK_MAX_TRADE_QTY - npcBuyQty,
    "world company remaining today after buy",
  );
  assert(
    npcBuy.listing.bankInventory === elite.bankInventory - npcBuyQty,
    "NPC bank inventory drops on buy",
  );
  assert(npcBuy.listing.price > elite.price, "NPC trade impact moves price");
  assert(
    (await npcCash()) === npcCashBefore + npcBuy.notional,
    "buy notional goes into world company cash",
  );
  const npcSell = await sellShares(buyer, elite.id, npcBuyQty / 2);
  assert(npcSell.ok && npcSell.side === "sell", "sell NPC shares back");
  assert(npcSell.holdingsMine === npcBuyQty / 2, "NPC holdings reduced");
  const npcCashAfterSell = npcCashBefore + npcBuy.notional - npcSell.notional;
  assert(
    (await npcCash()) === npcCashAfterSell,
    "world company cash pays the sale",
  );

  const npcPrice = npcSell.listing.price;
  const setNpcCash = (cash: number) =>
    pool.query(`UPDATE stock_listings SET npc_free_cash = $2 WHERE id = $1`, [
      elite.id,
      cash,
    ]);
  await setNpcCash(npcPrice * 5 - 1);
  const npcBeforeRefused = await tradeSnapshot(buyer, elite.id);
  assert(
    /covers only 4 shares/.test(await refusal(sellShares(buyer, elite.id, 5))),
    "world sale above cash is refused",
  );
  assert(
    (await tradeSnapshot(buyer, elite.id)) === npcBeforeRefused,
    "refused world sale changes nothing",
  );
  await sellShares(buyer, elite.id, 4);
  assert((await npcCash()) === npcPrice - 1, "world cash never below zero");
  await setNpcCash(npcCashAfterSell - npcPrice * 4);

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

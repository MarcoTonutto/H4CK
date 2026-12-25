/**
 * Stock&Tonic — player-company + seeded world-company stock market (MVP).
 *
 * Design locked by Marco 2026-12-08; agent-chosen parameters are marked
 * CHOICE and listed in the project report for confirmation.
 * World (NPC) companies: temporary alpha listing for production testing
 * (Marco 2026-12-13); same IPO/trade/midnight formulas, cash from
 * worldCompanyAvailableMoney(sec), dayNet midnight = 0.
 */

/** Store / OS id (lowercase, no separators — same pattern as bigblackmarket). */
export const STOCK_AND_TONIC_APP_ID = "stockandtonic" as const;

/** Visible app name. */
export const STOCK_AND_TONIC_NAME = "Stock&Tonic";

/** Store unlock — between AI Agents (10 000) and B.I.T.C.H. (50 000). */
export const STOCK_AND_TONIC_PRICE = 25_000;

/** Fee on every buy and every sell (sink), same shape as BigBlackMarket. */
export const STOCK_AND_TONIC_FEE_RATE = 0.02;

/** Minimum company cash to go public. */
export const STOCK_IPO_MIN_CASH = 1_000_000;

/** Minimum company age in UTC game days before IPO. */
export const STOCK_IPO_MIN_AGE_DAYS = 14;

/** Shares created at IPO (fixed for every listing). */
export const STOCK_IPO_TOTAL_SHARES = 1_000_000;

/**
 * Marco 2026-12-25: player-company IPO / fair divisor.
 * Share count stays STOCK_IPO_TOTAL_SHARES (1 000 000). Dividing valuation
 * cash by 1 000 makes the fair and IPO price 1 000 times the old
 * cash / 1 000 000 scale, so midnight does not pull the rebased market
 * price back down.
 */
export const STOCK_PLAYER_FAIR_VALUE_DIVISOR = 1_000;

/**
 * Marco 2026-12-25: NPC IPO / fair divisor (was 1 000).
 * World-company cash is 5 000 000…100 000 000 → prices ≈ 500…10000 so a ±2%
 * trade impact can still move the integer price by at least 1 (at 50 the float
 * tanh max still floors away the +1).
 */
export const STOCK_NPC_FAIR_VALUE_DIVISOR = 10_000;

/**
 * Fraction of IPO shares placed in the game bank inventory (30%).
 * The locked bank buyback reserve at IPO uses the same fraction of company
 * cash (Marco 2026-12-08): if the bank share ever becomes variable, the
 * reserve follows this ratio.
 */
export const STOCK_IPO_BANK_SHARE_NUM = 30;
export const STOCK_IPO_BANK_SHARE_DEN = 100;

/** Founder sell lock after listing (1 game month = 30 UTC game days). */
export const STOCK_FOUNDER_SELL_LOCK_DAYS = 30;

/**
 * Automatic dividend per-share amount stays locked this many game days
 * after each change (manual extra dividends are outside this lock).
 */
export const STOCK_DIVIDEND_VALUE_LOCK_DAYS = 30;

/** Default automatic dividend cadence. */
export const STOCK_DIVIDEND_DEFAULT_FREQUENCY = "weekly" as const;

export const STOCK_DIVIDEND_FREQUENCIES = [
  "daily",
  "weekly",
  "biweekly",
  "monthly",
] as const;

export type StockDividendFrequency =
  (typeof STOCK_DIVIDEND_FREQUENCIES)[number];

export function isStockDividendFrequency(
  value: string,
): value is StockDividendFrequency {
  return (STOCK_DIVIDEND_FREQUENCIES as readonly string[]).includes(value);
}

/** Game days between automatic dividend payments. */
export function stockDividendPeriodDays(
  frequency: StockDividendFrequency,
): number {
  switch (frequency) {
    case "daily":
      return 1;
    case "weekly":
      return 7;
    case "biweekly":
      return 14;
    case "monthly":
      return 30;
  }
}

/** CHOICE: capitalize trailing daily net over this many game days for fair value. */
export const STOCK_EARNINGS_MULTIPLE_DAYS = 30;

/** CHOICE: EMA blend for daily net into fair-value earnings (0..1). */
export const STOCK_NET_EMA_ALPHA = 0.15;

/**
 * CHOICE: after each midnight, price blends toward fair value by this fraction.
 * Soft mean reversion; keeps fundamentals in control without snapping.
 */
export const STOCK_FAIR_BLEND_ALPHA = 0.08;

/**
 * CHOICE: trade impact uses tanh(qty / scale). At scale shares the impact
 * approaches ~63% of the max impact fraction.
 */
export const STOCK_TRADE_IMPACT_SCALE = 10_000;

/** CHOICE: max fractional price move from a single trade (before clamp). */
export const STOCK_TRADE_IMPACT_MAX = 0.02;

/** CHOICE: Gaussian-ish noise stdev applied at midnight (fraction). */
export const STOCK_DAILY_NOISE_STDEV = 0.003;

/** CHOICE: hard daily band vs previous midnight close (±12%). */
export const STOCK_MAX_DAILY_MOVE = 0.12;

/** CHOICE: absolute price floor (integer money per share). */
export const STOCK_PRICE_FLOOR = 1;

/** CHOICE: max shares in one trade (technical anti-abuse). */
export const STOCK_MAX_TRADE_QTY = 50_000;

/** CHOICE: founder may never buy own shares (anti pump via bank). */
export const STOCK_FOUNDER_CAN_BUY_OWN = false;

/** CHOICE: listing does not require Stock&Tonic installed (Entrepeniour only). */
export const STOCK_IPO_REQUIRES_APP = false;

/** Trading always requires Stock&Tonic installed. */
export const STOCK_TRADE_REQUIRES_APP = true;

/**
 * CHOICE: how many trailing price-history points feed each list sparkline.
 * Enough for a readable mini trend without bloating the status payload.
 */
export const STOCK_SPARKLINE_POINTS = 14;

export type StockListingStatus = "listed" | "delisted";

/** Chart range keys offered in the detail UI (filtered by available history). */
export const STOCK_CHART_RANGES = ["1D", "1W", "1M", "3M", "ALL"] as const;
export type StockChartRange = (typeof STOCK_CHART_RANGES)[number];

/** Game days covered by each chart range (ALL = no filter). */
export function stockChartRangeDays(range: StockChartRange): number | null {
  switch (range) {
    case "1D":
      return 1;
    case "1W":
      return 7;
    case "1M":
      return 30;
    case "3M":
      return 90;
    case "ALL":
      return null;
  }
}

/** Player Entrepeniour company vs seeded world (NPC) company listing. */
export type StockListingKind = "player" | "npc";

export function stockIpoBankShares(
  total: number = STOCK_IPO_TOTAL_SHARES,
): number {
  return Math.floor(
    (total * STOCK_IPO_BANK_SHARE_NUM) / STOCK_IPO_BANK_SHARE_DEN,
  );
}

export function stockIpoFounderShares(
  total: number = STOCK_IPO_TOTAL_SHARES,
): number {
  return total - stockIpoBankShares(total);
}

/**
 * Locked buyback reserve carved from free cash at IPO.
 * Same ratio as bank share of total shares: floor(cash × NUM / DEN).
 * Example: 1_000_000 cash → 300_000 reserve.
 */
export function stockIpoBuybackReserveFromCash(cash: number): number {
  const c = Math.max(0, Math.floor(cash));
  return Math.floor(
    (c * STOCK_IPO_BANK_SHARE_NUM) / STOCK_IPO_BANK_SHARE_DEN,
  );
}

/** Total capital for fair / IPO price: free cash + locked buyback reserve. */
export function stockCompanyCapitalForValuation(
  freeCash: number,
  buybackReserve: number,
): number {
  return Math.floor(freeCash) + Math.max(0, Math.floor(buybackReserve));
}

/** Flat fee each side pays (floor of rate × notional). */
export function stockAndTonicFee(notional: number): number {
  const n = Math.max(0, Math.floor(notional));
  return Math.floor(n * STOCK_AND_TONIC_FEE_RATE);
}

/** Buyer pays notional + fee. */
export function stockAndTonicBuyerTotal(notional: number): number {
  const n = Math.max(0, Math.floor(notional));
  return n + stockAndTonicFee(n);
}

/** Seller receives notional − fee. */
export function stockAndTonicSellerPayout(notional: number): number {
  const n = Math.max(0, Math.floor(notional));
  return n - stockAndTonicFee(n);
}

/**
 * IPO / fair reference price from company cash and trailing daily net.
 * CHOICE formula: max(1, floor((cash + max(0, netEma) × multiple) / divisor)).
 * Default divisor is STOCK_PLAYER_FAIR_VALUE_DIVISOR (player companies).
 * World companies pass STOCK_NPC_FAIR_VALUE_DIVISOR via totalShares.
 * Negative earnings do not inflate cash; they only fail to add premium.
 */
export function stockFairValuePerShare(input: {
  cash: number;
  netEma: number;
  totalShares?: number;
  earningsMultipleDays?: number;
}): number {
  const shares = Math.max(
    1,
    Math.floor(input.totalShares ?? STOCK_PLAYER_FAIR_VALUE_DIVISOR),
  );
  const multiple = Math.max(
    0,
    Math.floor(input.earningsMultipleDays ?? STOCK_EARNINGS_MULTIPLE_DAYS),
  );
  const cash = Number.isFinite(input.cash) ? Math.floor(input.cash) : 0;
  const net = Number.isFinite(input.netEma) ? input.netEma : 0;
  const earningsPremium = Math.max(0, Math.floor(net)) * multiple;
  const equity = cash + earningsPremium;
  return Math.max(STOCK_PRICE_FLOOR, Math.floor(equity / shares));
}

/** Alias used at IPO (same formula; netEma may be 0 on day one). */
export function stockIpoInitialPrice(input: {
  cash: number;
  netEma?: number;
}): number {
  return stockFairValuePerShare({
    cash: input.cash,
    netEma: input.netEma ?? 0,
  });
}

/** NPC / world-company fair and IPO price (CHOICE divisor, not share count). */
export function stockNpcFairValuePerShare(input: {
  cash: number;
  netEma: number;
  earningsMultipleDays?: number;
}): number {
  return stockFairValuePerShare({
    cash: input.cash,
    netEma: input.netEma,
    totalShares: STOCK_NPC_FAIR_VALUE_DIVISOR,
    earningsMultipleDays: input.earningsMultipleDays,
  });
}

export function stockNpcIpoInitialPrice(input: {
  cash: number;
  netEma?: number;
}): number {
  return stockNpcFairValuePerShare({
    cash: input.cash,
    netEma: input.netEma ?? 0,
  });
}

/** Update EMA of daily net after a settle day. */
export function stockUpdateNetEma(
  previousEma: number,
  dayNet: number,
  alpha: number = STOCK_NET_EMA_ALPHA,
): number {
  const a = Math.min(1, Math.max(0, alpha));
  if (!Number.isFinite(previousEma)) return dayNet;
  return previousEma * (1 - a) + dayNet * a;
}

/**
 * Fractional trade impact in (−max, +max), buy = positive.
 * Non-linear tanh so large dumps/pumps yield diminishing returns.
 */
export function stockTradeImpactFraction(
  qty: number,
  side: "buy" | "sell",
): number {
  const q = Math.max(0, Math.floor(qty));
  if (q <= 0) return 0;
  const signed = side === "buy" ? 1 : -1;
  const raw = Math.tanh(q / STOCK_TRADE_IMPACT_SCALE);
  return signed * STOCK_TRADE_IMPACT_MAX * raw;
}

export function stockApplyTradeImpact(
  price: number,
  qty: number,
  side: "buy" | "sell",
): number {
  const p = Math.max(STOCK_PRICE_FLOOR, Math.floor(price));
  const impact = stockTradeImpactFraction(qty, side);
  const next = Math.floor(p * (1 + impact));
  return Math.max(STOCK_PRICE_FLOOR, next);
}

/** Soft blend of market price toward fair value. */
export function stockBlendTowardFair(
  price: number,
  fair: number,
  alpha: number = STOCK_FAIR_BLEND_ALPHA,
): number {
  const p = Math.max(STOCK_PRICE_FLOOR, Math.floor(price));
  const f = Math.max(STOCK_PRICE_FLOOR, Math.floor(fair));
  const a = Math.min(1, Math.max(0, alpha));
  return Math.max(STOCK_PRICE_FLOOR, Math.floor(p * (1 - a) + f * a));
}

/**
 * Deterministic unit noise in about [-2σ, 2σ] from a 0..1 seed fragment.
 * Used by midnight tick and the offline simulation script.
 */
export function stockUnitNoise(u01: number, stdev: number = STOCK_DAILY_NOISE_STDEV): number {
  const u = Math.min(1, Math.max(0, u01));
  // Irvin-Hall-ish: sum of 4 uniforms → approx normal, then scale.
  const n =
    u +
    ((u * 1.618_033_988_7) % 1) +
    ((u * 2.718_281_828_4) % 1) +
    ((u * 3.141_592_653_5) % 1) -
    2;
  return n * stdev;
}

export function stockApplyNoise(price: number, u01: number): number {
  const p = Math.max(STOCK_PRICE_FLOOR, Math.floor(price));
  const next = Math.floor(p * (1 + stockUnitNoise(u01)));
  return Math.max(STOCK_PRICE_FLOOR, next);
}

/** Clamp price vs a reference close by ±STOCK_MAX_DAILY_MOVE. */
export function stockClampDailyMove(
  price: number,
  referenceClose: number,
): number {
  const p = Math.max(STOCK_PRICE_FLOOR, Math.floor(price));
  const ref = Math.max(STOCK_PRICE_FLOOR, Math.floor(referenceClose));
  // Integer band: ±12% via floor(ref×12/100) to avoid float drift.
  const band = Math.floor((ref * 12) / 100);
  const lo = Math.max(STOCK_PRICE_FLOOR, ref - band);
  const hi = Math.max(lo, ref + band);
  return Math.min(hi, Math.max(lo, p));
}

/**
 * One midnight price step: fair blend + noise + daily clamp.
 * Hacks never call this directly; they only change company net/cash first.
 */
export function stockMidnightPriceStep(input: {
  price: number;
  fair: number;
  dayCloseReference: number;
  noiseU01: number;
}): number {
  const blended = stockBlendTowardFair(input.price, input.fair);
  const noisy = stockApplyNoise(blended, input.noiseU01);
  return stockClampDailyMove(noisy, input.dayCloseReference);
}

/** Pro-rata residual cash refund on delist (floor; leftover stays burned with company). */
export function stockDelistRefundPerShare(input: {
  residualCash: number;
  totalShares: number;
}): number {
  const cash = Math.max(0, Math.floor(input.residualCash));
  const shares = Math.max(1, Math.floor(input.totalShares));
  return Math.floor(cash / shares);
}

export interface StockListingView {
  id: string;
  /** Null after the company row is deleted; archive keeps the listing. */
  companyId: string | null;
  /** Seeded world_targets id when listingKind is npc; otherwise null. */
  worldTargetId: string | null;
  listingKind: StockListingKind;
  companyName: string;
  sectorId: string;
  status: StockListingStatus;
  listedAt: string;
  listedGameDay: string;
  delistedAt: string | null;
  delistedGameDay: string | null;
  totalShares: number;
  bankInventory: number;
  /** Locked company reserve for bank buybacks (0 when company gone / archive). */
  buybackReserve: number;
  price: number;
  fairValue: number;
  netEma: number;
  /**
   * Midnight reference used for the daily band; also the baseline for
   * intraday change (price − dayCloseReference) until the next midnight.
   */
  dayCloseReference: number;
  /** price − dayCloseReference (integer money). */
  change: number;
  /** Percent change vs dayCloseReference (0 when reference is 0). */
  changePct: number;
  /**
   * Trailing price samples for list sparklines (newest last).
   * Empty on payloads that skip sparkline loading.
   */
  sparkline: number[];
  /** Null for seeded world (NPC) listings (no founder account). */
  founderAccountId: string | null;
  founderSellUnlockedGameDay: string;
  dividendPerShare: number;
  dividendFrequency: StockDividendFrequency;
  dividendValueLockedUntilGameDay: string | null;
  lastAutoDividendGameDay: string | null;
}

export interface StockHoldingView {
  listingId: string;
  companyId: string | null;
  companyName: string;
  shares: number;
  price: number;
  /** Mark-to-market = shares × price (integer). */
  marketValue: number;
  /** Weighted average buy price (trade price; fees excluded). */
  avgCost: number;
  /** shares × avgCost (integer). */
  costBasis: number;
  /** marketValue − costBasis. */
  pnl: number;
  /** Percent P&L vs costBasis; null when costBasis is 0. */
  pnlPct: number | null;
}

/** Aggregate portfolio strip on the Stock&Tonic dashboard. */
export interface StockPortfolioSummary {
  totalMarketValue: number;
  totalCostBasis: number;
  totalPnl: number;
  /** Percent vs totalCostBasis; null when cost is 0. */
  totalPnlPct: number | null;
  positionCount: number;
}

/**
 * Extra company facts on the listing detail screen.
 * Only fields already available from listings / companies / world seed.
 */
export interface StockCompanyFacts {
  sectorId: string;
  sectorName: string | null;
  nationId: string | null;
  nationName: string | null;
  founderNick: string | null;
  listingKind: StockListingKind;
  /** Free company cash (player) or npc_free_cash (world). */
  freeCash: number;
  buybackReserve: number;
  /** freeCash + buybackReserve. */
  totalCapital: number;
  /** totalShares − bankInventory (shares outside the bank). */
  floatShares: number;
  /** Shares available to buy from the bank. */
  bankLiquidity: number;
  /** EMA of daily net (player settle); 0 for world companies today. */
  dailyNetEma: number;
}

export interface StockPricePoint {
  at: string;
  gameDayUtc: string | null;
  price: number;
  fairValue: number;
  reason: string;
}

export interface StockDividendPoint {
  at: string;
  gameDayUtc: string;
  perShare: number;
  totalPaid: number;
  kind: "automatic" | "manual";
}

export interface StockAndTonicStatusResponse {
  installed: boolean;
  money: number;
  feeRate: number;
  maxTradeQty: number;
  listings: StockListingView[];
  /** Delisted titles kept for price/dividend chart archive. */
  archive: StockListingView[];
  holdings: StockHoldingView[];
  portfolio: StockPortfolioSummary;
  gameDayUtc: string;
  note: string;
}

export interface StockListingDetailResponse {
  listing: StockListingView;
  company: StockCompanyFacts;
  holdingsMine: number;
  /** Weighted average cost of the caller's position (0 if none). */
  avgCost: number;
  /** Mark-to-market P&L for the caller's position. */
  positionPnl: number;
  positionPnlPct: number | null;
  priceHistory: StockPricePoint[];
  dividendHistory: StockDividendPoint[];
  canBuy: boolean;
  canSell: boolean;
  buyBlockedReason: string | null;
  sellBlockedReason: string | null;
  gameDayUtc: string;
}

export interface StockTradeRequest {
  listingId: string;
  qty: number;
}

export interface StockTradeResponse {
  ok: true;
  side: "buy" | "sell";
  qty: number;
  price: number;
  notional: number;
  fee: number;
  moneyDelta: number;
  moneyAfter: number;
  bankInventory: number;
  holdingsMine: number;
  listing: StockListingView;
}

export interface EntrepeniourListingStatus {
  listed: boolean;
  canGoPublic: boolean;
  blockedReason: string | null;
  requirements: {
    minCash: number;
    minAgeDays: number;
    companyCash: number;
    companyAgeDays: number;
  };
  listing: StockListingView | null;
  dividendPerShare: number;
  dividendFrequency: StockDividendFrequency;
  dividendValueLockedUntilGameDay: string | null;
  canChangeDividend: boolean;
  changeDividendBlockedReason: string | null;
}

export interface SetStockDividendRequest {
  perShare: number;
  frequency: StockDividendFrequency;
}

export interface PayManualDividendRequest {
  perShare: number;
}

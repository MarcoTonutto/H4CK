/**
 * Stock&Tonic pure formula + price path unit tests.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  STOCK_AND_TONIC_FEE_RATE,
  STOCK_AND_TONIC_PRICE,
  STOCK_FOUNDER_SELL_LOCK_DAYS,
  STOCK_IPO_MIN_AGE_DAYS,
  STOCK_IPO_MIN_CASH,
  STOCK_IPO_TOTAL_SHARES,
  STOCK_NPC_FAIR_VALUE_DIVISOR,
  STOCK_PLAYER_FAIR_VALUE_DIVISOR,
  STOCK_PRICE_FLOOR,
  STOCK_SPARKLINE_POINTS,
  stockChartRangeDays,
  stockNpcFairValuePerShare,
  stockNpcIpoInitialPrice,
  stockAndTonicBuyerTotal,
  stockAndTonicFee,
  stockAndTonicSellerPayout,
  stockApplyTradeImpact,
  stockClampDailyMove,
  stockDelistRefundPerShare,
  stockDividendPeriodDays,
  stockFairValuePerShare,
  stockIpoBankShares,
  stockIpoBuybackReserveFromCash,
  stockIpoFounderShares,
  stockIpoInitialPrice,
  stockCompanyCapitalForValuation,
  stockMidnightPriceStep,
  stockTradeImpactFraction,
  stockUpdateNetEma,
} from "../../packages/shared/src/stock-and-tonic.ts";
import { worldCompanyAvailableMoney } from "../../packages/shared/src/security-bands.ts";

describe("stock-and-tonic constants", () => {
  it("locks Marco numbers", () => {
    assert.equal(STOCK_AND_TONIC_PRICE, 25_000);
    assert.equal(STOCK_AND_TONIC_FEE_RATE, 0.02);
    assert.equal(STOCK_IPO_MIN_CASH, 1_000_000);
    assert.equal(STOCK_IPO_MIN_AGE_DAYS, 14);
    assert.equal(STOCK_IPO_TOTAL_SHARES, 1_000_000);
    assert.equal(STOCK_PLAYER_FAIR_VALUE_DIVISOR, 100);
    assert.equal(stockIpoBankShares(), 300_000);
    assert.equal(stockIpoFounderShares(), 700_000);
    assert.equal(stockIpoBuybackReserveFromCash(1_000_000), 300_000);
    assert.equal(stockIpoBuybackReserveFromCash(2_000_000), 600_000);
    assert.equal(stockCompanyCapitalForValuation(700_000, 300_000), 1_000_000);
    assert.equal(STOCK_FOUNDER_SELL_LOCK_DAYS, 30);
    assert.equal(stockDividendPeriodDays("weekly"), 7);
    assert.equal(STOCK_SPARKLINE_POINTS, 14);
    assert.equal(stockChartRangeDays("1D"), 1);
    assert.equal(stockChartRangeDays("1W"), 7);
    assert.equal(stockChartRangeDays("1M"), 30);
    assert.equal(stockChartRangeDays("3M"), 90);
    assert.equal(stockChartRangeDays("ALL"), null);
  });
});

describe("stock-and-tonic fees", () => {
  it("burns 2% on buy and sell notional", () => {
    assert.equal(stockAndTonicFee(10_000), 200);
    assert.equal(stockAndTonicBuyerTotal(10_000), 10_200);
    assert.equal(stockAndTonicSellerPayout(10_000), 9_800);
  });
});

describe("stock-and-tonic price", () => {
  it("IPO price floors at cash / player fair divisor", () => {
    assert.equal(stockIpoInitialPrice({ cash: 1_000_000 }), 10_000);
    assert.ok(
      stockIpoInitialPrice({ cash: 5_000_000, netEma: 10_000 }) >= 50_000,
    );
  });

  it("fair value ignores negative earnings premium", () => {
    const fair = stockFairValuePerShare({ cash: 2_000_000, netEma: -50_000 });
    assert.equal(fair, 20_000);
  });

  it("trade impact is non-linear and bounded", () => {
    const small = stockTradeImpactFraction(100, "buy");
    const large = stockTradeImpactFraction(100_000, "buy");
    assert.ok(small > 0 && small < large);
    assert.ok(large < 0.021);
    const sell = stockTradeImpactFraction(1000, "sell");
    assert.ok(sell < 0);
    const p = stockApplyTradeImpact(100, 10_000, "buy");
    assert.ok(p >= STOCK_PRICE_FLOOR);
    assert.ok(p > 100);
  });

  it("midnight step stays inside daily band and never explodes", () => {
    let price = 100;
    const fair = 120;
    for (let day = 0; day < 365; day++) {
      price = stockMidnightPriceStep({
        price,
        fair,
        dayCloseReference: price,
        noiseU01: (day % 97) / 97,
      });
      assert.ok(price >= STOCK_PRICE_FLOOR);
      assert.ok(price < 10_000);
    }
  });

  it("clamp enforces max daily move", () => {
    assert.equal(stockClampDailyMove(200, 100), 112);
    assert.equal(stockClampDailyMove(50, 100), 88);
  });

  it("EMA blends toward new day net", () => {
    const next = stockUpdateNetEma(100, 200, 0.5);
    assert.equal(next, 150);
  });

  it("delist refund is floor of residual / shares", () => {
    assert.equal(
      stockDelistRefundPerShare({ residualCash: 999, totalShares: 1000 }),
      0,
    );
    assert.equal(
      stockDelistRefundPerShare({ residualCash: 2_000_000, totalShares: 1_000_000 }),
      2,
    );
  });

  it("world company IPO uses NPC fair divisor (CHOICE), not 1e6 shares", () => {
    const softCash = worldCompanyAvailableMoney(100);
    const eliteCash = worldCompanyAvailableMoney(320);
    assert.equal(softCash, 5_000_000);
    assert.equal(eliteCash, 100_000_000);
    assert.equal(STOCK_NPC_FAIR_VALUE_DIVISOR, 1_000);
    // Player formula uses divisor 100, not the 1e6 share count.
    assert.equal(stockIpoInitialPrice({ cash: softCash }), 50_000);
    assert.equal(stockIpoInitialPrice({ cash: eliteCash }), 1_000_000);
    // NPC CHOICE: cash / 1000 → soft 5000, elite 100000.
    assert.equal(stockNpcIpoInitialPrice({ cash: softCash }), 5000);
    assert.equal(stockNpcIpoInitialPrice({ cash: eliteCash }), 100_000);
    assert.equal(
      stockNpcFairValuePerShare({ cash: softCash, netEma: 0 }),
      5000,
    );
    assert.equal(stockIpoBuybackReserveFromCash(softCash), 1_500_000);
    assert.equal(stockIpoBuybackReserveFromCash(eliteCash), 30_000_000);
    assert.equal(
      stockCompanyCapitalForValuation(
        softCash - stockIpoBuybackReserveFromCash(softCash),
        stockIpoBuybackReserveFromCash(softCash),
      ),
      softCash,
    );
    // ±2% impact is visible at soft NPC price.
    assert.equal(stockApplyTradeImpact(100, 50_000, "buy"), 101);
  });
});

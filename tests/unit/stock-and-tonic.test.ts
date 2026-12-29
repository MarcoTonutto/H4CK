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
  STOCK_MAX_TRADE_QTY,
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
  stockDelistRefundPerShare,
  stockDividendPeriodDays,
  stockFairValuePerShare,
  stockIpoBankShares,
  stockIpoFounderShares,
  stockIpoInitialPrice,
  stockCashCoveredShares,
  stockDailyTradeLimitMessage,
  stockDailyTradeRemaining,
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
    assert.equal(STOCK_PLAYER_FAIR_VALUE_DIVISOR, 1_000_000);
    assert.equal(stockIpoBankShares(), 300_000);
    assert.equal(stockIpoFounderShares(), 700_000);
    assert.equal(STOCK_FOUNDER_SELL_LOCK_DAYS, 30);
    assert.equal(STOCK_MAX_TRADE_QTY, 50_000);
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
    assert.equal(stockIpoInitialPrice({ cash: 100_000_000 }), 100);
    assert.equal(stockIpoInitialPrice({ cash: 1_000_000 }), 1);
    assert.equal(
      stockIpoInitialPrice({ cash: 100_000_000, netEma: 100_000 }),
      103,
    );
  });

  it("fair value ignores negative earnings premium", () => {
    const fair = stockFairValuePerShare({ cash: 2_000_000, netEma: -50_000 });
    assert.equal(fair, 2);
  });

  it("trade impact is non-linear tanh without the old 2 percent cap", () => {
    const small = stockTradeImpactFraction(100, "buy");
    const large = stockTradeImpactFraction(100_000, "buy");
    assert.ok(small > 0 && small < large);
    assert.ok(large > 0.9 && large < 1);
    const sell = stockTradeImpactFraction(1000, "sell");
    assert.ok(sell < 0);
    const p = stockApplyTradeImpact(100, 10_000, "buy");
    assert.ok(p >= STOCK_PRICE_FLOOR);
    assert.ok(p > 100);
    assert.equal(stockTradeImpactFraction(10_000, "buy"), Math.tanh(1));
  });

  it("trade impact rounds to the nearest whole price", () => {
    assert.equal(stockApplyTradeImpact(100, 1, "sell"), 100);
    assert.equal(stockApplyTradeImpact(50, 1, "buy"), 50);
    // 10 000 shares move 100 by tanh(1) ≈ 76.16, not by the old 1.52.
    assert.equal(stockApplyTradeImpact(100, 10_000, "buy"), 176);
    assert.equal(stockApplyTradeImpact(100, 10_000, "sell"), 24);
    // 3 000 shares move 100 by tanh(0.3) ≈ 29.13.
    assert.equal(stockApplyTradeImpact(100, 3_000, "buy"), 129);
    assert.equal(stockApplyTradeImpact(100, 3_000, "sell"), 71);
    assert.equal(
      stockApplyTradeImpact(STOCK_PRICE_FLOOR, 50_000, "sell"),
      STOCK_PRICE_FLOOR,
    );
  });

  it("daily remaining shares count buys and sells together", () => {
    assert.equal(stockDailyTradeRemaining(0), 50_000);
    assert.equal(stockDailyTradeRemaining(100), 49_900);
    assert.equal(stockDailyTradeRemaining(50_000), 0);
    assert.equal(stockDailyTradeRemaining(60_000), 0);
    assert.equal(
      stockDailyTradeLimitMessage(49_900),
      "You can trade 49,900 more shares of this title today.",
    );
    assert.equal(
      stockDailyTradeLimitMessage(0),
      "You have no shares left to trade on this title today.",
    );
  });

  it("midnight step blends toward fair and never explodes", () => {
    let price = 100;
    const fair = 120;
    for (let day = 0; day < 365; day++) {
      price = stockMidnightPriceStep({
        price,
        fair,
        noiseU01: (day % 97) / 97,
      });
      assert.ok(price >= STOCK_PRICE_FLOOR);
      assert.ok(price < 10_000);
    }
  });

  it("midnight keeps a trade move larger than 12 percent from the last close", () => {
    const noisy = stockMidnightPriceStep({
      price: 200,
      fair: 200,
      noiseU01: 0.5,
    });
    assert.ok(noisy > 112);
    assert.ok(Math.abs(noisy - 200) < 5);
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

  it("world companies use the player scale", () => {
    const softCash = worldCompanyAvailableMoney(100);
    const eliteCash = worldCompanyAvailableMoney(320);
    assert.equal(softCash, 5_000_000);
    assert.equal(eliteCash, 100_000_000);
    assert.equal(STOCK_NPC_FAIR_VALUE_DIVISOR, STOCK_IPO_TOTAL_SHARES);
    for (const cash of [softCash, eliteCash]) {
      assert.equal(
        stockNpcIpoInitialPrice({ cash }),
        stockIpoInitialPrice({ cash }),
      );
    }
    assert.equal(stockNpcIpoInitialPrice({ cash: softCash }), 5);
    assert.equal(stockNpcIpoInitialPrice({ cash: eliteCash }), 100);
    assert.equal(
      stockNpcFairValuePerShare({ cash: eliteCash, netEma: 0 }),
      100,
    );
  });

  it("cash covers whole shares only", () => {
    assert.equal(stockCashCoveredShares(4_999, 100), 49);
    assert.equal(stockCashCoveredShares(5_000, 100), 50);
    assert.equal(stockCashCoveredShares(99, 100), 0);
    assert.equal(stockCashCoveredShares(-5_000, 100), 0);
  });
});

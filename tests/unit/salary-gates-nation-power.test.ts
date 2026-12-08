/**
 * Entrepeniour salary: floor 0, per-person ceiling from lookback income,
 * no combat extract gate. H4CK nations: player-facing label is "Nation power".
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as shared from "@h4ck/shared";
import {
  COMPANY_SALARY_ALWAYS_ALLOWED,
  COMPANY_SALARY_REVENUE_LOOKBACK_DAYS,
  COMPANY_SALARY_REVENUE_SHARE,
  DEFAULT_EMPLOYEE_DAILY_SALARY,
  MIN_EMPLOYEE_DAILY_SALARY,
  formatNationPowerLabel,
  maxDailySalaryFromLookbackIncome,
} from "@h4ck/shared";

describe("Entrepeniour salary gates", () => {
  it("keeps floor 0 / default 100 and has no extract combat constant", () => {
    assert.equal(MIN_EMPLOYEE_DAILY_SALARY, 0);
    assert.equal(DEFAULT_EMPLOYEE_DAILY_SALARY, 100);
    assert.equal(
      "ENTREPENIOUR_EXTRACT_MIN_COMBAT" in shared,
      false,
      "combat extract gate constant must be removed",
    );
    assert.equal(
      "combatLevel" in shared,
      false,
      "combatLevel helper was only for the extract gate",
    );
  });

  it("caps daily salary with always-allowed floor and 5% of lookback income", () => {
    assert.equal(COMPANY_SALARY_ALWAYS_ALLOWED, 10_000);
    assert.equal(COMPANY_SALARY_REVENUE_SHARE, 0.05);
    assert.equal(COMPANY_SALARY_REVENUE_LOOKBACK_DAYS, 30);
    assert.equal(maxDailySalaryFromLookbackIncome(0), 10_000);
    assert.equal(maxDailySalaryFromLookbackIncome(100_000), 10_000); // 5% = 5k < 10k
    assert.equal(maxDailySalaryFromLookbackIncome(200_000), 10_000); // 5% = 10k
    assert.equal(maxDailySalaryFromLookbackIncome(1_000_000), 50_000); // 5% = 50k
    // avgDaily × 30 ≡ sum: 5% × (avg × 30) = 5% × sum
    const sum = 400_000;
    const avgDaily = sum / COMPANY_SALARY_REVENUE_LOOKBACK_DAYS;
    assert.equal(
      maxDailySalaryFromLookbackIncome(sum),
      Math.max(
        COMPANY_SALARY_ALWAYS_ALLOWED,
        Math.floor(COMPANY_SALARY_REVENUE_SHARE * avgDaily * 30),
      ),
    );
  });
});

describe("Nation power label", () => {
  it("formats as Nation power N", () => {
    assert.equal(formatNationPowerLabel(14), "Nation power 14");
    assert.equal(formatNationPowerLabel(2.9), "Nation power 2");
    assert.equal(formatNationPowerLabel(-3), "Nation power 0");
  });
});

/**
 * Entrepeniour salary: floor 0, no design per-person max (technical
 * Number.MAX_SAFE_INTEGER stop only), no combat extract gate.
 * H4CK nations: player-facing label is "Nation power".
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as shared from "@h4ck/shared";
import {
  DEFAULT_EMPLOYEE_DAILY_SALARY,
  MAX_EMPLOYEE_DAILY_SALARY,
  MIN_EMPLOYEE_DAILY_SALARY,
  formatNationPowerLabel,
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

  it("has no design salary ceiling; only a technical safe-integer stop", () => {
    assert.equal(MAX_EMPLOYEE_DAILY_SALARY, Number.MAX_SAFE_INTEGER);
    assert.equal(
      "COMPANY_SALARY_ALWAYS_ALLOWED" in shared,
      false,
      "lookback always-allowed ceiling must be removed",
    );
    assert.equal(
      "COMPANY_SALARY_REVENUE_SHARE" in shared,
      false,
      "lookback revenue share must be removed",
    );
    assert.equal(
      "COMPANY_SALARY_REVENUE_LOOKBACK_DAYS" in shared,
      false,
      "lookback window must be removed",
    );
    assert.equal(
      "maxDailySalaryFromLookbackIncome" in shared,
      false,
      "lookback ceiling helper must be removed",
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

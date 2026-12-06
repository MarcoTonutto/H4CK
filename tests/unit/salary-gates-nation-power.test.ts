/**
 * Entrepeniour salary: no combat extract gate / no % cap.
 * H4CK nations: player-facing label is "Nation power".
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as shared from "@h4ck/shared";
import {
  DEFAULT_EMPLOYEE_DAILY_SALARY,
  MIN_EMPLOYEE_DAILY_SALARY,
  formatNationPowerLabel,
} from "@h4ck/shared";

describe("Entrepeniour salary gates", () => {
  it("allows any non-negative salary floor and has no extract combat constant", () => {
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
});

describe("Nation power label", () => {
  it("formats as Nation power N", () => {
    assert.equal(formatNationPowerLabel(14), "Nation power 14");
    assert.equal(formatNationPowerLabel(2.9), "Nation power 2");
    assert.equal(formatNationPowerLabel(-3), "Nation power 0");
  });
});

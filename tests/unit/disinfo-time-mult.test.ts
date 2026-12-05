/**
 * DISINFO_TIME_MULT resta costante nominata in shared (valore 2.5).
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DISINFO_TIME_MULT,
  disinfoMinutes,
  stealRawMinutes,
} from "@h4ck/shared";

describe("DISINFO_TIME_MULT", () => {
  it("è la costante 2.5 usata dalla durata disinformazione", () => {
    assert.equal(DISINFO_TIME_MULT, 2.5);
    const sec = 500;
    const speed = 10;
    const floor = 120;
    const expected = Math.max(
      floor,
      stealRawMinutes(sec, speed) * DISINFO_TIME_MULT,
    );
    assert.equal(disinfoMinutes(sec, speed, floor), expected);
    assert.equal(expected, Math.max(120, ((120 * 500) / 10) * 2.5));
  });
});

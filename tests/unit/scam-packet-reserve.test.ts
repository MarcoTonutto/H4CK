import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  SABOTAGE_PACKETS_CONSUMED,
  SCAM_PACKETS_FOR_CAP,
  SCAM_PCT_CAP,
  SCAM_PCT_MIN,
  computeScamTake,
  scamPacketsConsumed,
  scamPctFromPackets,
} from "@h4ck/shared";

describe("scam packet qty clamps and shared cap knob", () => {
  it("keeps SCAM_PCT_CAP as the shared ceiling knob at 50%", () => {
    assert.equal(SCAM_PCT_CAP, 0.5);
    assert.equal(SCAM_PCT_MIN, 0.0001);
    assert.equal(SCAM_PACKETS_FOR_CAP, 100_000);
    assert.equal(scamPctFromPackets(1000), 0.25);
    assert.equal(scamPctFromPackets(100_000), SCAM_PCT_CAP);
  });

  it("scam qty max is min(held, SCAM_PACKETS_FOR_CAP)", () => {
    const clamp = (held: number) =>
      Math.min(Math.max(0, Math.floor(held)), SCAM_PACKETS_FOR_CAP);
    assert.equal(clamp(0), 0);
    assert.equal(clamp(1), 1);
    assert.equal(clamp(50), 50);
    assert.equal(clamp(1500), 1500);
    assert.equal(clamp(1001), 1001);
    assert.equal(clamp(100_000), 100_000);
    assert.equal(clamp(100_001), 100_000);
  });

  it("reserved qty drives take and consume, not a later recount", () => {
    const reserved = 40;
    const laterHeld = 200;
    assert.equal(
      computeScamTake(100_000, reserved),
      Math.floor(100_000 * scamPctFromPackets(reserved)),
    );
    assert.notEqual(
      computeScamTake(100_000, reserved),
      computeScamTake(100_000, laterHeld),
    );
    assert.equal(scamPacketsConsumed(reserved), reserved);
  });

  it("sabotage still uses the fixed 100 data ceiling", () => {
    assert.equal(SABOTAGE_PACKETS_CONSUMED, 100);
    const maxForSabotage = (held: number) =>
      Math.min(Math.max(0, Math.floor(held)), SABOTAGE_PACKETS_CONSUMED);
    assert.equal(maxForSabotage(40), 40);
    assert.equal(maxForSabotage(100), 100);
    assert.equal(maxForSabotage(250), 100);
  });
});

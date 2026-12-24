/**
 * Truffa: curva a tratti 0,01% / 10% / 25% / 50%, N=0 vietato.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  SCAM_PACKETS_FOR_CAP,
  SCAM_PCT_AT_100,
  SCAM_PCT_AT_1000,
  SCAM_PCT_CAP,
  SCAM_PCT_MIN,
  computeScamTake,
  scamPacketsConsumed,
  scamPctFromPackets,
} from "@h4ck/shared";

describe("truffa curva a tratti", () => {
  it("punti fissi: 1 dato 0,01%, 100 dati 10%, 1000 dati 25%, 100000 dati 50%", () => {
    assert.equal(SCAM_PCT_MIN, 0.0001);
    assert.equal(SCAM_PCT_AT_100, 0.1);
    assert.equal(SCAM_PCT_AT_1000, 0.25);
    assert.equal(SCAM_PCT_CAP, 0.5);
    assert.equal(SCAM_PACKETS_FOR_CAP, 100_000);
    assert.equal(scamPctFromPackets(1), 0.0001);
    assert.equal(scamPctFromPackets(100), 0.1);
    assert.equal(scamPctFromPackets(1000), 0.25);
    assert.equal(scamPctFromPackets(100_000), 0.5);
    assert.equal(scamPctFromPackets(0), 0);
  });

  it("tra un punto e l'altro sale in modo uguale a ogni dato", () => {
    const step1to100 = (0.1 - 0.0001) / 99;
    assert.ok(Math.abs(scamPctFromPackets(2) - (0.0001 + step1to100)) < 1e-12);
    assert.ok(
      Math.abs(scamPctFromPackets(50) - (0.0001 + step1to100 * 49)) < 1e-12,
    );
    const step100to1000 = (0.25 - 0.1) / 900;
    assert.ok(
      Math.abs(scamPctFromPackets(101) - (0.1 + step100to1000)) < 1e-12,
    );
    const step1000toCap = (0.5 - 0.25) / 99_000;
    assert.ok(
      Math.abs(scamPctFromPackets(1001) - (0.25 + step1000toCap)) < 1e-12,
    );
    let prev = scamPctFromPackets(1);
    for (const n of [2, 50, 100, 101, 500, 1000, 1001, 50_000, 100_000, 200_000]) {
      const pct = scamPctFromPackets(n);
      assert.ok(pct >= prev - 1e-15, `${n}: ${pct} >= ${prev}`);
      prev = pct;
    }
    assert.equal(scamPctFromPackets(100_000), scamPctFromPackets(250_000));
  });

  it("take zero se mancano dati; altrimenti floor(saldo × pct)", () => {
    assert.equal(computeScamTake(100_000, 0), 0);
    assert.equal(computeScamTake(100_000, -1), 0);
    assert.equal(computeScamTake(0, 10), 0);

    const balance = 100_000;
    assert.equal(computeScamTake(balance, 1), Math.floor(balance * 0.0001));
    assert.equal(computeScamTake(balance, 100), Math.floor(balance * 0.1));
    assert.equal(computeScamTake(balance, 1000), Math.floor(balance * 0.25));
    assert.equal(computeScamTake(balance, 100_000), Math.floor(balance * 0.5));
    assert.equal(computeScamTake(10, 1), 0);
  });

  it("consuma fino a 100000 dati al successo", () => {
    assert.equal(scamPacketsConsumed(0), 0);
    assert.equal(scamPacketsConsumed(1), 1);
    assert.equal(scamPacketsConsumed(500), 500);
    assert.equal(scamPacketsConsumed(1000), 1000);
    assert.equal(scamPacketsConsumed(2500), 2500);
    assert.equal(scamPacketsConsumed(100_000), 100_000);
    assert.equal(scamPacketsConsumed(100_001), 100_000);
  });
});

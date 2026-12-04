/**
 * Truffa v2: curva log 1%–25%, N=0 → take 0 / vietato.
 * Attesi da docs/sistemi-gioco.md.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  scamPctFromPackets,
  computeScamTake,
  scamPacketsConsumed,
} from "@h4ck/shared";

/** Doc: pct = 0.01 + 0.24 × ln(n) / ln(1000), n clamp 1..1000; n=0 → 0 */
function expectedScamPct(packetQty: number): number {
  const raw = Math.max(0, Math.floor(packetQty));
  if (raw <= 0) return 0;
  const n = Math.min(1000, raw);
  if (n <= 1) return 0.01;
  return 0.01 + 0.24 * (Math.log(n) / Math.log(1000));
}

describe("truffa v2", () => {
  it("1 pacchetto → 1%, 1000 pacchetti → 25%", () => {
    assert.equal(scamPctFromPackets(1), 0.01);
    assert.ok(Math.abs(scamPctFromPackets(1000) - 0.25) < 1e-12);
    assert.equal(scamPctFromPackets(0), 0);
  });

  it("curva logaritmica tra 1 e 1000", () => {
    const mid = scamPctFromPackets(10);
    const expected = expectedScamPct(10);
    assert.ok(Math.abs(mid - expected) < 1e-12);
    assert.ok(mid > 0.01 && mid < 0.25);
    // Monotona non decrescente
    let prev = scamPctFromPackets(1);
    for (const n of [2, 10, 100, 500, 1000, 5000]) {
      const pct = scamPctFromPackets(n);
      assert.ok(pct >= prev - 1e-15, `${n}: ${pct} >= ${prev}`);
      assert.ok(Math.abs(pct - expectedScamPct(n)) < 1e-12);
      prev = pct;
    }
    // Oltre 1000 resta al tetto 25%
    assert.equal(scamPctFromPackets(1000), scamPctFromPackets(9999));
  });

  it("rimborso (take) zero se mancano pacchetti; altrimenti floor(saldo × pct)", () => {
    assert.equal(computeScamTake(100_000, 0), 0);
    assert.equal(computeScamTake(100_000, -1), 0);
    assert.equal(computeScamTake(0, 10), 0);

    const balance = 100_000;
    assert.equal(computeScamTake(balance, 1), Math.floor(balance * 0.01));
    assert.equal(computeScamTake(balance, 1000), Math.floor(balance * 0.25));
    const n = 10;
    assert.equal(
      computeScamTake(balance, n),
      Math.floor(balance * expectedScamPct(n)),
    );
  });

  it("consuma fino a 1000 pacchetti al successo", () => {
    assert.equal(scamPacketsConsumed(0), 0);
    assert.equal(scamPacketsConsumed(1), 1);
    assert.equal(scamPacketsConsumed(500), 500);
    assert.equal(scamPacketsConsumed(1000), 1000);
    assert.equal(scamPacketsConsumed(2500), 1000);
  });
});

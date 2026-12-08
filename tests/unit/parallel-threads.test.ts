/**
 * Parallel Threads: cost curve 5000 ×5^n and manual slot cap.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  PARALLEL_THREADS_BASE_COST,
  PARALLEL_THREADS_BASE_SLOTS,
  PARALLEL_THREADS_COST_MULTIPLIER,
  PARALLEL_THREADS_MAX_LEVEL_SAFE,
  parallelThreadsCanUpgrade,
  parallelThreadsManualSlotCap,
  parallelThreadsNextCost,
  parallelThreadsUpgradeCost,
} from "@h4ck/shared";

describe("Parallel Threads costi e slot", () => {
  it("primo upgrade 5000, poi ×5 sul precedente", () => {
    assert.equal(PARALLEL_THREADS_BASE_COST, 5_000);
    assert.equal(PARALLEL_THREADS_COST_MULTIPLIER, 5);
    assert.equal(parallelThreadsUpgradeCost(1), 5_000);
    assert.equal(parallelThreadsUpgradeCost(2), 25_000);
    assert.equal(parallelThreadsUpgradeCost(3), 125_000);
    assert.equal(parallelThreadsUpgradeCost(4), 625_000);
  });

  it("next cost da livello corrente", () => {
    assert.equal(parallelThreadsNextCost(0), 5_000);
    assert.equal(parallelThreadsNextCost(1), 25_000);
    assert.equal(parallelThreadsNextCost(2), 125_000);
  });

  it("senza upgrade resta 1 slot manuale; ogni livello ne aggiunge uno", () => {
    assert.equal(PARALLEL_THREADS_BASE_SLOTS, 1);
    assert.equal(parallelThreadsManualSlotCap(0), 1);
    assert.equal(parallelThreadsManualSlotCap(1), 2);
    assert.equal(parallelThreadsManualSlotCap(3), 4);
  });

  it("ferma gli upgrade quando il costo supera il safe integer", () => {
    assert.equal(
      parallelThreadsNextCost(PARALLEL_THREADS_MAX_LEVEL_SAFE),
      null,
    );
    assert.equal(parallelThreadsCanUpgrade(PARALLEL_THREADS_MAX_LEVEL_SAFE), false);
    assert.equal(
      parallelThreadsCanUpgrade(PARALLEL_THREADS_MAX_LEVEL_SAFE - 1),
      true,
    );
    assert.equal(
      parallelThreadsUpgradeCost(PARALLEL_THREADS_MAX_LEVEL_SAFE),
      PARALLEL_THREADS_BASE_COST *
        PARALLEL_THREADS_COST_MULTIPLIER **
          (PARALLEL_THREADS_MAX_LEVEL_SAFE - 1),
    );
    assert.ok(
      parallelThreadsUpgradeCost(PARALLEL_THREADS_MAX_LEVEL_SAFE) <=
        Number.MAX_SAFE_INTEGER,
    );
    assert.throws(() =>
      parallelThreadsUpgradeCost(PARALLEL_THREADS_MAX_LEVEL_SAFE + 1),
    );
  });
});

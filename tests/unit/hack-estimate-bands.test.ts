/**
 * Fasce semaforo stime H4CK (tempo + probabilità) per le icone lista bersagli.
 * Soglie da decisioni Marco / docs/sistemi-gioco.md.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  HACK_ETA_GREEN_MAX_MS,
  HACK_ETA_YELLOW_MAX_MS,
  HACK_SUCCESS_GREEN_MIN_CHANCE,
  HACK_SUCCESS_YELLOW_MIN_CHANCE,
  hackEtaBand,
  hackEstimateBands,
  hackSuccessBand,
} from "@h4ck/shared";

describe("fasce tempo stime H4CK", () => {
  it("verde sotto 30 minuti, giallo da 30 minuti a 3 ore, rosso oltre", () => {
    assert.equal(hackEtaBand(0), "green");
    assert.equal(hackEtaBand(29 * 60 * 1000), "green");
    assert.equal(hackEtaBand(HACK_ETA_GREEN_MAX_MS - 1), "green");
    assert.equal(hackEtaBand(HACK_ETA_GREEN_MAX_MS), "yellow");
    assert.equal(hackEtaBand(60 * 60 * 1000), "yellow");
    assert.equal(hackEtaBand(HACK_ETA_YELLOW_MAX_MS), "yellow");
    assert.equal(hackEtaBand(HACK_ETA_YELLOW_MAX_MS + 1), "red");
    assert.equal(hackEtaBand(24 * 60 * 60 * 1000), "red");
  });

  it("tratta valori non finiti come zero (verde)", () => {
    assert.equal(hackEtaBand(Number.NaN), "green");
    assert.equal(hackEtaBand(-5000), "green");
  });
});

describe("fasce probabilità stime H4CK", () => {
  it("verde da 80% in su, giallo 50–79%, rosso sotto 50% (arrotondato)", () => {
    assert.equal(hackSuccessBand(1), "green");
    assert.equal(hackSuccessBand(HACK_SUCCESS_GREEN_MIN_CHANCE), "green");
    assert.equal(hackSuccessBand(0.795), "green"); // rounds to 80
    assert.equal(hackSuccessBand(0.794), "yellow"); // rounds to 79
    assert.equal(hackSuccessBand(HACK_SUCCESS_YELLOW_MIN_CHANCE), "yellow");
    assert.equal(hackSuccessBand(0.495), "yellow"); // rounds to 50
    assert.equal(hackSuccessBand(0.494), "red"); // rounds to 49
    assert.equal(hackSuccessBand(0), "red");
  });
});

describe("hackEstimateBands", () => {
  it("restituisce entrambe le fasce dalla stessa stima", () => {
    assert.deepEqual(
      hackEstimateBands({
        durationMs: 15 * 60 * 1000,
        successChance: 0.82,
      }),
      { eta: "green", success: "green" },
    );
    assert.deepEqual(
      hackEstimateBands({
        durationMs: 2 * 60 * 60 * 1000,
        successChance: 0.6,
      }),
      { eta: "yellow", success: "yellow" },
    );
    assert.deepEqual(
      hackEstimateBands({
        durationMs: 4 * 60 * 60 * 1000,
        successChance: 0.2,
      }),
      { eta: "red", success: "red" },
    );
  });
});

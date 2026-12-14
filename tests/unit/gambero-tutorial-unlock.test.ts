import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  gamberoTutorialAppUnlocked,
  isGamberoTutorialStoreApp,
} from "../../packages/shared/src/gambero.ts";

describe("gamberoTutorialAppUnlocked", () => {
  it("locks tutorial apps with no progress", () => {
    assert.equal(gamberoTutorialAppUnlocked(null, "workworkwork"), false);
    assert.equal(gamberoTutorialAppUnlocked(undefined, "h4ck"), false);
  });

  it("unlocks each tutorial app from its step onward", () => {
    assert.equal(gamberoTutorialAppUnlocked("work", "workworkwork"), true);
    assert.equal(gamberoTutorialAppUnlocked("work", "serverhub"), false);
    assert.equal(gamberoTutorialAppUnlocked("server", "serverhub"), true);
    assert.equal(gamberoTutorialAppUnlocked("server", "h4ck"), false);
    assert.equal(gamberoTutorialAppUnlocked("hack_app", "h4ck"), true);
    assert.equal(gamberoTutorialAppUnlocked("steal", "bigblackmarket"), false);
    assert.equal(gamberoTutorialAppUnlocked("market", "bigblackmarket"), true);
    assert.equal(gamberoTutorialAppUnlocked("scam", "bigblackmarket"), true);
    assert.equal(gamberoTutorialAppUnlocked("done", "h4ck"), true);
  });

  it("does not gate non-tutorial Store apps", () => {
    assert.equal(isGamberoTutorialStoreApp("moneybank"), false);
    assert.equal(gamberoTutorialAppUnlocked(null, "moneybank"), true);
    assert.equal(gamberoTutorialAppUnlocked("work", "entrepeniour"), true);
  });
});

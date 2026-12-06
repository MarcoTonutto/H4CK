/**
 * H4CK target search policy (client + server match mode).
 * Regression: player nick search used prefix-only LIKE while NPCs used contains,
 * so mid-string queries looked like "search does not work".
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  normalizeTargetSearchQuery,
  personTargetSearchMatchMode,
  shouldFetchTargetSearch,
  targetSearchNeedsQuery,
} from "../../apps/web/src/lib/h4ckTargetSearch.ts";

describe("normalizeTargetSearchQuery", () => {
  it("trims whitespace so space-only input does not fetch", () => {
    assert.equal(normalizeTargetSearchQuery("  Duna  "), "Duna");
    assert.equal(normalizeTargetSearchQuery("   "), "");
  });
});

describe("shouldFetchTargetSearch", () => {
  it("requires a non-empty query for person and company", () => {
    assert.equal(targetSearchNeedsQuery("person"), true);
    assert.equal(targetSearchNeedsQuery("company"), true);
    assert.equal(targetSearchNeedsQuery("nation"), false);

    assert.equal(
      shouldFetchTargetSearch({ category: "person", query: "" }),
      false,
    );
    assert.equal(
      shouldFetchTargetSearch({ category: "person", query: "  " }),
      false,
    );
    assert.equal(
      shouldFetchTargetSearch({ category: "person", query: "Duna" }),
      true,
    );
    assert.equal(
      shouldFetchTargetSearch({ category: "company", query: "a" }),
      true,
    );
    assert.equal(
      shouldFetchTargetSearch({ category: "nation", query: "" }),
      true,
    );
  });
});

describe("personTargetSearchMatchMode", () => {
  it("uses contains matching for player nicks and NPC labels", () => {
    assert.equal(personTargetSearchMatchMode(), "contains");
  });
});

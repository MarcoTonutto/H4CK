import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sanitizePlayerText } from "../../packages/shared/src/profiles.ts";

describe("sanitizePlayerText", () => {
  it("strips tags and control characters, keeps inner spaces", () => {
    assert.equal(
      sanitizePlayerText("  hi <b>there</b>\u0007  ", 500),
      "hi there",
    );
  });

  it("slices to max", () => {
    assert.equal(sanitizePlayerText("abcdef", 3), "abc");
  });
});

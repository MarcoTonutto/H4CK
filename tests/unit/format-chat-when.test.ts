import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatChatWhen } from "../../apps/web/src/lib/formatChatWhen.ts";

describe("formatChatWhen", () => {
  it("formats day month and 24-hour time without AM/PM", () => {
    const out = formatChatWhen("2026-12-13T13:35:00.000Z");
    assert.match(out, /\d{1,2}\s+\w{3}\s+\d{2}:\d{2}/);
    assert.doesNotMatch(out, /AM|PM/i);
  });

  it("returns empty string for invalid input", () => {
    assert.equal(formatChatWhen("not-a-date"), "");
  });
});

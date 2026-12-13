/**
 * Action rate limits: Redis when ready, otherwise the process map.
 */
import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import {
  ACTION_RATE_LIMIT_MESSAGE,
  ActionRateLimitError,
  assertActionRateLimit,
  resetActionRateLimitForTests,
} from "../../apps/server/src/security/actionRateLimit.ts";

describe("action rate limits", () => {
  const subject = "test-action-rate-subject";

  after(async () => {
    await resetActionRateLimitForTests("report", subject);
    await resetActionRateLimitForTests("userfacesSearch", subject);
  });

  it("allows a burst then returns 429 with Retry-After semantics", async () => {
    await resetActionRateLimitForTests("report", subject);
    for (let i = 0; i < 5; i++) {
      await assertActionRateLimit("report", subject);
    }
    let err: unknown;
    try {
      await assertActionRateLimit("report", subject);
    } catch (caught) {
      err = caught;
    }
    assert.ok(err instanceof ActionRateLimitError);
    assert.equal(err.statusCode, 429);
    assert.equal(err.code, "RATE_LIMIT");
    assert.equal(err.message, ACTION_RATE_LIMIT_MESSAGE);
    assert.ok(err.retryAfterSeconds >= 1);
  });

  it("search bucket is independent from reports", async () => {
    await resetActionRateLimitForTests("userfacesSearch", subject);
    await assertActionRateLimit("userfacesSearch", subject);
  });
});

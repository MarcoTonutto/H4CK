/**
 * Blocco Redis: un solo acquirente; il secondo salta; dopo il rilascio si può riprendere.
 */
import "dotenv/config";
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { connectRedis, redis } from "../../apps/server/src/redis.js";
import { withDistributedLock } from "../../apps/server/src/worker/distributedLock.js";

const KEY = "h4ck:test:distributed-lock";

describe("withDistributedLock", () => {
  before(async () => {
    await connectRedis();
    await redis.del(KEY);
  });

  after(async () => {
    try {
      await redis.del(KEY);
      redis.disconnect();
    } catch {
      /* ignore */
    }
  });

  it("un holder esegue, il concorrente salta, poi un nuovo run acquisisce", async () => {
    let firstStarted = false;
    let firstDone = false;
    let releaseFirst!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const first = withDistributedLock(KEY, 5_000, async () => {
      firstStarted = true;
      await gate;
      firstDone = true;
    });

    // Wait until the first holder owns the lock
    for (let i = 0; i < 50 && !firstStarted; i++) {
      await new Promise((r) => setTimeout(r, 20));
    }
    assert.equal(firstStarted, true);

    const second = await withDistributedLock(KEY, 5_000, async () => {
      throw new Error("second holder must not run");
    });
    assert.equal(second, "skipped");

    releaseFirst();
    assert.equal(await first, "ran");
    assert.equal(firstDone, true);

    const third = await withDistributedLock(KEY, 5_000, async () => {});
    assert.equal(third, "ran");
  });
});

/**
 * Registration mode defaults and invite shared constants.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  INVALID_INVITE_CODE_MESSAGE,
  INVITE_CODE_PREFIX_LENGTH,
  INVITE_CODE_RANDOM_BYTES,
  INVITE_FAIL_LIMIT_PER_IP,
  INVITE_FAIL_WINDOW_MS,
  isRegistrationMode,
} from "../../packages/shared/src/index.ts";
import { computeRegistrationMode } from "../../apps/server/src/config.ts";

describe("registration mode", () => {
  it("production defaults to invite when unset", () => {
    assert.equal(
      computeRegistrationMode({ NODE_ENV: "production" }),
      "invite",
    );
  });

  it("non-production defaults to open when unset", () => {
    assert.equal(computeRegistrationMode({ NODE_ENV: "development" }), "open");
    assert.equal(computeRegistrationMode({ NODE_ENV: "test" }), "open");
    assert.equal(computeRegistrationMode({}), "open");
  });

  it("explicit invite or open always wins", () => {
    assert.equal(
      computeRegistrationMode({
        NODE_ENV: "development",
        REGISTRATION_MODE: "invite",
      }),
      "invite",
    );
    assert.equal(
      computeRegistrationMode({
        NODE_ENV: "production",
        REGISTRATION_MODE: "open",
      }),
      "open",
    );
  });

  it("rejects unknown REGISTRATION_MODE values", () => {
    assert.throws(
      () =>
        computeRegistrationMode({
          NODE_ENV: "production",
          REGISTRATION_MODE: "closed",
        }),
      /Invalid REGISTRATION_MODE/,
    );
  });

  it("knows invite and open only", () => {
    assert.equal(isRegistrationMode("invite"), true);
    assert.equal(isRegistrationMode("open"), true);
    assert.equal(isRegistrationMode("closed"), false);
  });
});

describe("invite constants", () => {
  it("keeps uniform error copy and CHOICE sizes", () => {
    assert.equal(INVALID_INVITE_CODE_MESSAGE, "Invalid invite code");
    assert.equal(INVITE_CODE_RANDOM_BYTES, 24);
    assert.equal(INVITE_CODE_PREFIX_LENGTH, 8);
    assert.equal(INVITE_FAIL_LIMIT_PER_IP, 8);
    assert.equal(INVITE_FAIL_WINDOW_MS, 15 * 60 * 1000);
  });
});

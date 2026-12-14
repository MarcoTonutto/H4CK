import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { USERFACES_NICK_INVALID_MESSAGE } from "../../packages/shared/src/userfaces.ts";
import { parseRegisterBody } from "../../apps/server/src/auth/registerValidation.ts";

describe("first-install register body validation", () => {
  const base = {
    email: "player@example.com",
    password: "SecretPass1",
    nick: "Player_One",
    acceptLegal: true,
  };

  it("accepts normal email, password with symbols, nick, null avatar", () => {
    const parsed = parseRegisterBody({
      ...base,
      password: "Ab cd!@#$12",
      avatarId: null,
      bio: "hello",
    });
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.data.email, "player@example.com");
      assert.equal(parsed.data.password, "Ab cd!@#$12");
      assert.equal(parsed.data.nick, "Player_One");
      assert.equal(parsed.data.avatarId, null);
    }
  });

  it("trims email, nick, invite and accepts plus-tag emails", () => {
    const parsed = parseRegisterBody({
      ...base,
      email: "  user+tag@gmail.com  ",
      nick: "  Nick_OK  ",
      inviteCode: "  ABCD1234EFGH5678IJKL9012MNOP3456  ",
    });
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.data.email, "user+tag@gmail.com");
      assert.equal(parsed.data.nick, "Nick_OK");
      assert.equal(parsed.data.inviteCode, "ABCD1234EFGH5678IJKL9012MNOP3456");
    }
  });

  it("does not reject passwords that contain spaces or symbols", () => {
    const parsed = parseRegisterBody({
      ...base,
      password: " pass word! ",
    });
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      // Password is not trimmed: spaces are part of the secret.
      assert.equal(parsed.data.password, " pass word! ");
    }
  });

  it("returns a clear email message instead of Invalid email or password", () => {
    const parsed = parseRegisterBody({
      ...base,
      email: "not-an-email",
    });
    assert.equal(parsed.ok, false);
    if (!parsed.ok) {
      assert.equal(parsed.error, "Enter a valid email address.");
      assert.notEqual(parsed.error, "Invalid email or password");
    }
  });

  it("returns a clear nick message when nick is missing or too short", () => {
    const missing = parseRegisterBody({
      email: base.email,
      password: base.password,
      acceptLegal: true,
    });
    assert.equal(missing.ok, false);
    if (!missing.ok) {
      assert.equal(missing.error, USERFACES_NICK_INVALID_MESSAGE);
      assert.notEqual(missing.error, "Invalid email or password");
      assert.doesNotMatch(missing.error, /\bchars?\b/i);
    }

    const short = parseRegisterBody({ ...base, nick: "ab" });
    assert.equal(short.ok, false);
    if (!short.ok) {
      assert.equal(short.error, USERFACES_NICK_INVALID_MESSAGE);
    }
  });

  it("returns a clear nick message when nick has illegal characters", () => {
    const parsed = parseRegisterBody({
      ...base,
      nick: "Bad-Nick!",
    });
    assert.equal(parsed.ok, false);
    if (!parsed.ok) {
      assert.equal(parsed.error, USERFACES_NICK_INVALID_MESSAGE);
      assert.notEqual(parsed.error, "Invalid email or password");
      assert.doesNotMatch(parsed.error, /\bchars?\b/i);
    }
  });

  it("returns a clear password message when too short", () => {
    const parsed = parseRegisterBody({
      ...base,
      password: "1234567",
    });
    assert.equal(parsed.ok, false);
    if (!parsed.ok) {
      assert.equal(parsed.error, "Password must be 8 to 128 characters.");
    }
  });

  it("treats whitespace-only invite as omitted", () => {
    const parsed = parseRegisterBody({
      ...base,
      inviteCode: "   ",
    });
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.data.inviteCode, undefined);
    }
  });
});

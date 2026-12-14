import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseRegisterBody } from "../../apps/server/src/auth/registerValidation.ts";

describe("register body validation (no public name)", () => {
  const base = {
    email: "player@example.com",
    password: "SecretPass1",
    acceptLegal: true,
  };

  it("accepts email, password with symbols, invite, and ignores nick fields", () => {
    const parsed = parseRegisterBody({
      ...base,
      password: "Ab cd!@#$12",
      inviteCode: "ABCD1234EFGH5678IJKL9012MNOP3456",
      nick: "ShouldBeIgnored",
      avatarId: "hacker-01",
      bio: "ignored",
    });
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.data.email, "player@example.com");
      assert.equal(parsed.data.password, "Ab cd!@#$12");
      assert.equal(
        parsed.data.inviteCode,
        "ABCD1234EFGH5678IJKL9012MNOP3456",
      );
      assert.equal(
        "nick" in parsed.data,
        false,
        "register body has no nick field",
      );
    }
  });

  it("trims email and invite; accepts plus-tag emails", () => {
    const parsed = parseRegisterBody({
      ...base,
      email: "  user+tag@gmail.com  ",
      inviteCode: "  ABCD1234EFGH5678IJKL9012MNOP3456  ",
    });
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.data.email, "user+tag@gmail.com");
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

  it("accepts register without a public name", () => {
    const parsed = parseRegisterBody({
      email: base.email,
      password: base.password,
      acceptLegal: true,
    });
    assert.equal(parsed.ok, true);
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

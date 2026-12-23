/**
 * Origin allowlist and auth rate limit (in-memory fallback, no HTTP).
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  filterPublicCorsOrigins,
  isHttpOriginAllowed,
  isLoopbackOrNativeOrigin,
  isWebSocketOriginAllowed,
} from "../../apps/server/src/auth/origin.ts";
import {
  AUTH_RATE_LIMIT,
  AUTH_RATE_LIMIT_MESSAGE,
  AuthRateLimitError,
  assertLoginNotLimited,
  assertRegisterNotLimited,
  recordLoginFailure,
  recordLoginSuccess,
  resetAuthRateLimitForTests,
} from "../../apps/server/src/auth/rateLimit.ts";
import { SECURITY_HEADERS } from "../../apps/server/src/auth/securityHeaders.ts";

describe("origin allowlist", () => {
  const allowed = ["https://play.example.com"];

  it("HTTP allows missing origin, WebSocket does not", () => {
    assert.equal(isHttpOriginAllowed(undefined, allowed), true);
    assert.equal(isWebSocketOriginAllowed(undefined, allowed), false);
  });

  it("both require a listed origin when Origin is sent", () => {
    assert.equal(
      isHttpOriginAllowed("https://play.example.com", allowed),
      true,
    );
    assert.equal(
      isWebSocketOriginAllowed("https://play.example.com", allowed),
      true,
    );
    assert.equal(isHttpOriginAllowed("https://evil.example", allowed), false);
    assert.equal(
      isWebSocketOriginAllowed("https://evil.example", allowed),
      false,
    );
  });

  it("production strips loopback and Capacitor unless native flag", () => {
    assert.equal(isLoopbackOrNativeOrigin("http://localhost"), true);
    assert.equal(isLoopbackOrNativeOrigin("http://localhost:5173"), true);
    assert.equal(isLoopbackOrNativeOrigin("capacitor://localhost"), true);
    assert.equal(isLoopbackOrNativeOrigin("https://play.example.com"), false);
    const mixed = [
      "https://play.example.com",
      "http://localhost",
      "capacitor://localhost",
    ];
    assert.deepEqual(filterPublicCorsOrigins(mixed, "production", false), [
      "https://play.example.com",
    ]);
    assert.deepEqual(filterPublicCorsOrigins(mixed, "production", true), mixed);
    assert.deepEqual(
      filterPublicCorsOrigins(mixed, "development", false),
      mixed,
    );
  });
});

describe("security headers", () => {
  it("forbids framing and omits HSTS", () => {
    assert.equal(SECURITY_HEADERS["X-Frame-Options"], "DENY");
    assert.equal(
      SECURITY_HEADERS["Content-Security-Policy"],
      "frame-ancestors 'none'",
    );
    assert.equal(SECURITY_HEADERS["Strict-Transport-Security"], undefined);
  });
});

describe("auth rate limit", () => {
  it("allows 10 failed logins per email, then locks", async () => {
    assert.equal(AUTH_RATE_LIMIT.loginMaxFailuresPerAccount, 10);
    const ip = `203.0.113.${Math.floor(Math.random() * 200) + 1}`;
    const email = `rate-lock-${Date.now()}@example.com`;
    await resetAuthRateLimitForTests(ip, email);
    for (let i = 0; i < AUTH_RATE_LIMIT.loginMaxFailuresPerAccount - 1; i++) {
      await assertLoginNotLimited(ip, email);
      await recordLoginFailure(ip, email);
    }
    await assertLoginNotLimited(ip, email);
    await recordLoginFailure(ip, email);
    await assert.rejects(
      () => assertLoginNotLimited(ip, email),
      (err: unknown) => {
        assert.ok(err instanceof AuthRateLimitError);
        assert.equal(err.statusCode, 429);
        assert.equal(err.message, AUTH_RATE_LIMIT_MESSAGE);
        return true;
      },
    );
    await recordLoginSuccess(email);
    await resetAuthRateLimitForTests(ip, email);
    await assertLoginNotLimited(ip, email);
  });

  it("caps login attempts per IP", async () => {
    const ip = `198.51.100.${Math.floor(Math.random() * 200) + 1}`;
    const email = `rate-ip-${Date.now()}@example.com`;
    await resetAuthRateLimitForTests(ip, email);
    for (let i = 0; i < AUTH_RATE_LIMIT.loginMaxAttemptsPerIp; i++) {
      await assertLoginNotLimited(ip, `other-${i}-${email}`);
    }
    await assert.rejects(
      () => assertLoginNotLimited(ip, email),
      AuthRateLimitError,
    );
    await resetAuthRateLimitForTests(ip, email);
  });

  it("caps registration per IP", async () => {
    const ip = `192.0.2.${Math.floor(Math.random() * 200) + 1}`;
    const email = `rate-reg-${Date.now()}@example.com`;
    await resetAuthRateLimitForTests(ip, email);
    for (let i = 0; i < AUTH_RATE_LIMIT.registerMaxPerIp; i++) {
      await assertRegisterNotLimited(ip, `u${i}-${email}`);
    }
    await assert.rejects(
      () => assertRegisterNotLimited(ip, email),
      AuthRateLimitError,
    );
    await resetAuthRateLimitForTests(ip, email);
  });
});

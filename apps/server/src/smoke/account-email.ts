import "dotenv/config";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import cookie from "@fastify/cookie";
import Fastify from "fastify";
import { GAMBERO_EMAIL } from "@h4ck/shared";
import { waitForAccountEmails } from "../auth/accountEmail.js";
import {
  getAccountEmailSettings,
  type AccountEmail,
} from "../auth/accountEmailDelivery.js";
import { startSmtpFixture } from "./smtpFixture.js";
import { anonymizeAccount } from "../auth/anonymize.js";
import { createSessionToken, hashPassword, hashToken } from "../auth/crypto.js";
import { createInviteCode } from "../auth/invites.js";
import { AUTH_RATE_LIMIT } from "../auth/rateLimit.js";
import { COOKIE_NAME } from "../auth/session.js";
import {
  getUserBySessionToken,
  loginAccount,
  setAccountPassword,
} from "../auth/service.js";
import { pool } from "../db/pool.js";
import { ensurePlayerBots } from "../economy/playerBots.js";
import { ensureGamberoSeeded, onPlayerNickReady } from "../gambero/service.js";
import { registerWebSocket } from "../realtime/ws.js";
import { redis } from "../redis.js";
import { authRoutes } from "../routes/auth.js";
import { upsertMyProfile } from "../social/profile.js";

const ENV_KEYS = [
  "AUTH_EMAIL_TRANSPORT",
  "AUTH_EMAIL_LOCAL_DIRECTORY",
  "AUTH_PUBLIC_URL",
  "AUTH_EMAIL_FROM",
  "AUTH_SMTP_HOST",
  "AUTH_SMTP_PORT",
  "AUTH_SMTP_USER",
  "AUTH_SMTP_PASSWORD",
  "AUTH_SMTP_TLS_INSECURE",
  "REGISTRATION_MODE",
  "NODE_ENV",
] as const;

async function main() {
  const previous = new Map(ENV_KEYS.map((key) => [key, process.env[key]]));
  const directory = await mkdtemp(join(tmpdir(), "h4ck-email-test-"));
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const email = `email-test-${stamp}@example.com`;
  const unknown = `unknown-${stamp}@example.com`;
  const legacyEmail = `legacy-${stamp}@example.com`;
  const closedEmail = `closed-${stamp}@example.com`;
  const invitedEmail = `invited-${stamp}@example.com`;
  const smtpEmail = `smtp-${stamp}@example.com`;
  const password = "initial-test-password";
  const newPassword = "changed-test-password";
  const emails = [
    email,
    unknown,
    legacyEmail,
    closedEmail,
    invitedEmail,
    smtpEmail,
  ];
  const ids: string[] = [];
  let inviteId: string | null = null;
  let ipCounter = 0;
  const ipPrefix = `198.18.${Math.floor(Math.random() * 200) + 1}`;
  const usedIps = new Set<string>();

  Object.assign(process.env, {
    NODE_ENV: "test",
    AUTH_EMAIL_TRANSPORT: "local",
    AUTH_EMAIL_LOCAL_DIRECTORY: directory,
    AUTH_PUBLIC_URL: "http://localhost:5173",
    REGISTRATION_MODE: "open",
  });

  const app = Fastify({ logger: false });

  async function post(
    url: string,
    payload: Record<string, unknown>,
    fixedIp?: string,
  ) {
    ipCounter += 1;
    const ip = fixedIp ?? `${ipPrefix}.${ipCounter}`;
    usedIps.add(ip);
    const response = await app.inject({
      method: "POST",
      url,
      payload,
      remoteAddress: ip,
      headers: { host: "untrusted.example.com" },
    });
    await waitForAccountEmails();
    return response;
  }

  async function mail(
    to: string,
    purpose: AccountEmail["purpose"],
  ): Promise<Array<AccountEmail & { createdAt: string }>> {
    const files = (await readdir(directory))
      .filter((file) => file.endsWith(".json"))
      .sort();
    const result: Array<AccountEmail & { createdAt: string }> = [];
    for (const file of files) {
      const item = JSON.parse(
        await readFile(join(directory, file), "utf8"),
      ) as AccountEmail & { createdAt: string };
      if (item.to === to && item.purpose === purpose) result.push(item);
    }
    return result;
  }

  async function latestToken(
    to: string,
    purpose: AccountEmail["purpose"],
  ): Promise<string> {
    const messages = await mail(to, purpose);
    const last = messages[messages.length - 1];
    assert(last, `expected ${purpose} email`);
    const match = last.text.match(/#(confirm-email|reset-password)=([^\s]+)/);
    assert(match?.[2], "email contains a link");
    return decodeURIComponent(match[2]);
  }

  function sessionFrom(response: { headers: Record<string, unknown> }): string {
    const raw = response.headers["set-cookie"];
    const values = Array.isArray(raw) ? raw : raw ? [raw] : [];
    for (const value of values) {
      const first = String(value).split(";")[0] ?? "";
      if (first.startsWith(`${COOKIE_NAME}=`)) {
        return first.slice(COOKIE_NAME.length + 1);
      }
    }
    return "";
  }

  async function accountId(address: string): Promise<string> {
    const { rows } = await pool.query<{ id: string }>(
      "SELECT id FROM accounts WHERE email = $1",
      [address],
    );
    assert(rows[0], "account exists");
    if (!ids.includes(rows[0].id)) ids.push(rows[0].id);
    return rows[0].id;
  }

  try {
    await app.register(cookie);
    await registerWebSocket(app);
    await app.register(authRoutes);
    await app.ready();
    await ensureGamberoSeeded();

    delete process.env.AUTH_EMAIL_TRANSPORT;
    assert.equal(getAccountEmailSettings(), null);
    const unavailable = await post("/api/auth/register", {
      email,
      password,
      acceptLegal: true,
    });
    assert.equal(unavailable.statusCode, 503);
    assert.equal(
      (await pool.query("SELECT 1 FROM accounts WHERE email = $1", [email]))
        .rowCount,
      0,
    );
    process.env.AUTH_EMAIL_TRANSPORT = "local";
    assert.equal(getAccountEmailSettings()?.confirmationSeconds, 24 * 60 * 60);
    assert.equal(getAccountEmailSettings()?.passwordResetSeconds, 60 * 60);
    process.env.NODE_ENV = "production";
    assert.equal(getAccountEmailSettings(), null);
    process.env.AUTH_EMAIL_TRANSPORT = "smtp";
    process.env.AUTH_PUBLIC_URL = "https://futureh4ck.duckdns.org";
    assert.equal(getAccountEmailSettings(), null);
    process.env.NODE_ENV = "test";
    process.env.AUTH_EMAIL_TRANSPORT = "local";
    process.env.AUTH_PUBLIC_URL = "http://localhost:5173";

    const registered = await post("/api/auth/register", {
      email: `  ${email.toUpperCase()}  `,
      password,
      acceptLegal: true,
    });
    assert.equal(registered.statusCode, 201, registered.body);
    assert.equal(registered.json().confirmationRequired, true);
    assert.equal(sessionFrom(registered), "");
    const id = await accountId(email);
    assert.equal((await mail(email, "email_confirmation")).length, 1);
    const firstConfirmation = await latestToken(email, "email_confirmation");
    const confirmationMail = (await mail(email, "email_confirmation"))[0]!;
    assert(confirmationMail.text.includes("http://localhost:5173/#"));
    assert(!confirmationMail.text.includes("untrusted.example.com"));

    const stored = await pool.query<{
      token_hash: string;
      seconds: string;
    }>(
      `SELECT token_hash,
              EXTRACT(EPOCH FROM (expires_at - created_at))::text AS seconds
       FROM account_email_tokens WHERE account_id = $1`,
      [id],
    );
    assert.equal(stored.rows[0]?.token_hash, hashToken(firstConfirmation));
    assert.equal(Number(stored.rows[0]?.seconds), 86400);

    const wrong = await post("/api/auth/login", {
      email,
      password: "wrong-test-password",
    });
    assert.equal(wrong.statusCode, 401);
    assert.equal(wrong.json().error, "Invalid email or password");
    const blockedLogin = await post("/api/auth/login", { email, password });
    assert.equal(blockedLogin.statusCode, 403);
    assert.equal(sessionFrom(blockedLogin), "");

    const premature = createSessionToken();
    await pool.query(
      `INSERT INTO sessions (account_id, token_hash, expires_at)
       VALUES ($1, $2, now() + interval '1 hour')`,
      [id, hashToken(premature)],
    );
    assert.equal(await getUserBySessionToken(premature), null);

    const wrongPurpose = await post("/api/auth/password/reset", {
      token: firstConfirmation,
      password: newPassword,
    });
    assert.equal(wrongPurpose.statusCode, 400);

    assert.match(confirmationMail.text, /expires 24 hours after it was sent/);
    // Age the link as if 24 hours and one second had passed.
    await pool.query(
      `UPDATE account_email_tokens
       SET created_at = created_at - interval '24 hours 1 second',
           expires_at = expires_at - interval '24 hours 1 second'
       WHERE account_id = $1`,
      [id],
    );
    assert.equal(
      (
        await post("/api/auth/email/confirm", {
          token: firstConfirmation,
        })
      ).statusCode,
      400,
    );

    const resent = await post("/api/auth/email/resend", { email });
    const resentUnknown = await post("/api/auth/email/resend", {
      email: unknown,
    });
    assert.equal(resent.statusCode, 200);
    assert.deepEqual(resent.json(), resentUnknown.json());
    assert.equal((await mail(email, "email_confirmation")).length, 2);
    const confirmation = await latestToken(email, "email_confirmation");
    assert.notEqual(confirmation, firstConfirmation);
    // A confirmation link is still valid after 23 hours.
    await pool.query(
      `UPDATE account_email_tokens
       SET created_at = created_at - interval '23 hours',
           expires_at = expires_at - interval '23 hours'
       WHERE token_hash = $1`,
      [hashToken(confirmation)],
    );

    const confirmations = await Promise.all([
      post("/api/auth/email/confirm", { token: confirmation }),
      post("/api/auth/email/confirm", { token: confirmation }),
    ]);
    assert.deepEqual(
      confirmations.map((response) => response.statusCode).sort(),
      [200, 400],
    );

    const login1 = await post("/api/auth/login", { email, password });
    const login2 = await post("/api/auth/login", { email, password });
    assert.equal(login1.statusCode, 200, login1.body);
    assert.equal(login2.statusCode, 200, login2.body);
    const session1 = sessionFrom(login1);
    const session2 = sessionFrom(login2);
    assert(session1 && session2);

    const me = await app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { cookie: `${COOKIE_NAME}=${session1}` },
    });
    assert.equal(me.json().user.needsUserFacesProfile, true);
    await upsertMyProfile(id, `Mail${stamp.slice(-12)}`, "Email test");
    await onPlayerNickReady(id);
    const tutorial = await pool.query<{ step: string }>(
      "SELECT step FROM gambero_onboarding WHERE account_id = $1",
      [id],
    );
    assert.equal(tutorial.rows[0]?.step, "work");

    const recovery = await post("/api/auth/password/forgot", { email });
    const recoveryUnknown = await post("/api/auth/password/forgot", {
      email: unknown,
    });
    assert.equal(recovery.statusCode, 200);
    assert.equal(recoveryUnknown.statusCode, 200);
    assert.deepEqual(recovery.json(), recoveryUnknown.json());
    assert.equal((await mail(unknown, "password_reset")).length, 0);
    const expiredReset = await latestToken(email, "password_reset");
    const resetLifetime = await pool.query<{ seconds: string }>(
      `SELECT EXTRACT(EPOCH FROM (expires_at - created_at))::text AS seconds
       FROM account_email_tokens WHERE token_hash = $1`,
      [hashToken(expiredReset)],
    );
    assert.equal(Number(resetLifetime.rows[0]?.seconds), 3600);
    assert.match(
      (await mail(email, "password_reset"))[0]!.text,
      /expires 1 hour after it was sent/,
    );
    await pool.query(
      `UPDATE account_email_tokens
       SET created_at = created_at - interval '1 hour 1 second',
           expires_at = expires_at - interval '1 hour 1 second'
       WHERE token_hash = $1`,
      [hashToken(expiredReset)],
    );
    assert.equal(
      (
        await post("/api/auth/password/reset", {
          token: expiredReset,
          password: newPassword,
        })
      ).statusCode,
      400,
    );

    await post("/api/auth/password/forgot", { email });
    const reset = await latestToken(email, "password_reset");
    // A password reset link is still valid after 59 minutes.
    await pool.query(
      `UPDATE account_email_tokens
       SET created_at = created_at - interval '59 minutes',
           expires_at = expires_at - interval '59 minutes'
       WHERE token_hash = $1`,
      [hashToken(reset)],
    );
    assert.equal(
      (
        await post("/api/auth/password/reset", {
          token: reset,
          password: "short",
        })
      ).statusCode,
      400,
    );
    assert(await getUserBySessionToken(session1));

    const address = await app.listen({ port: 0, host: "127.0.0.1" });
    const { default: WebSocket } = await import("ws");
    const socket = new WebSocket(`${address.replace("http", "ws")}/ws`, {
      headers: {
        origin: "http://localhost:5173",
        cookie: `${COOKIE_NAME}=${session1}`,
      },
    });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("WebSocket did not become ready")),
        5000,
      );
      socket.on("error", reject);
      socket.on("message", (data) => {
        const message = JSON.parse(String(data)) as { type: string };
        if (message.type === "ready") {
          clearTimeout(timer);
          resolve();
        }
      });
    });
    const closedSocket = new Promise<number>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("WebSocket remained open")),
        5000,
      );
      socket.on("close", (code) => {
        clearTimeout(timer);
        resolve(code);
      });
    });

    const changed = await post("/api/auth/password/reset", {
      token: reset,
      password: newPassword,
    });
    assert.equal(changed.statusCode, 200, changed.body);
    assert.equal(await closedSocket, 4001);
    assert.equal(await getUserBySessionToken(session1), null);
    assert.equal(await getUserBySessionToken(session2), null);
    assert.equal(
      (
        await post("/api/auth/password/reset", {
          token: reset,
          password: "another-test-password",
        })
      ).statusCode,
      400,
    );
    assert.equal(
      (await post("/api/auth/login", { email, password })).statusCode,
      401,
    );
    const afterReset = await post("/api/auth/login", {
      email,
      password: newPassword,
    });
    assert.equal(afterReset.statusCode, 200, afterReset.body);
    assert.equal(afterReset.json().user.needsUserFacesProfile, false);

    // Manual administrator changes invalidate outstanding recovery links.
    await post("/api/auth/password/forgot", { email });
    const beforeManual = await latestToken(email, "password_reset");
    await setAccountPassword(id, newPassword);
    assert.equal(
      (
        await post("/api/auth/password/reset", {
          token: beforeManual,
          password,
        })
      ).statusCode,
      400,
    );

    // Existing accounts keep signing in without confirming their email.
    const legacy = await pool.query<{ id: string }>(
      `INSERT INTO accounts (email, password_hash, email_confirmation_state)
       VALUES ($1, $2, 'legacy') RETURNING id`,
      [legacyEmail, await hashPassword(password)],
    );
    const legacyId = legacy.rows[0]!.id;
    ids.push(legacyId);
    const legacyLogin = await post("/api/auth/login", {
      email: legacyEmail,
      password,
    });
    assert.equal(legacyLogin.statusCode, 200, legacyLogin.body);
    const legacySession = sessionFrom(legacyLogin);
    assert(legacySession);
    assert.equal((await getUserBySessionToken(legacySession))?.id, legacyId);
    await loginAccount(legacyEmail, password);
    await post("/api/auth/email/resend", { email: legacyEmail });
    assert.equal((await mail(legacyEmail, "email_confirmation")).length, 0);
    const legacyState = await pool.query<{
      email_confirmation_state: string;
      email_confirmed_at: Date | null;
    }>(
      `SELECT email_confirmation_state, email_confirmed_at
       FROM accounts WHERE id = $1`,
      [legacyId],
    );
    assert.equal(legacyState.rows[0]?.email_confirmation_state, "legacy");
    assert.equal(legacyState.rows[0]?.email_confirmed_at, null);

    // Blocked, closed, system and bot accounts do not receive recovery email.
    await post("/api/auth/password/forgot", { email: legacyEmail });
    const blockedToken = await latestToken(legacyEmail, "password_reset");
    await pool.query("UPDATE accounts SET blocked_at = now() WHERE id = $1", [
      legacyId,
    ]);
    const beforeBlocked = (await mail(legacyEmail, "password_reset")).length;
    const blockedRequest = await post("/api/auth/password/forgot", {
      email: legacyEmail,
    });
    assert.deepEqual(blockedRequest.json(), recoveryUnknown.json());
    assert.equal(
      (await mail(legacyEmail, "password_reset")).length,
      beforeBlocked,
    );
    assert.equal(
      (
        await post("/api/auth/password/reset", {
          token: blockedToken,
          password: newPassword,
        })
      ).statusCode,
      400,
    );

    const closing = await post("/api/auth/register", {
      email: closedEmail,
      password,
      acceptLegal: true,
    });
    assert.equal(closing.statusCode, 201);
    const closedId = await accountId(closedEmail);
    const closedToken = await latestToken(closedEmail, "email_confirmation");
    await anonymizeAccount({
      accountId: closedId,
      actorAccountId: null,
      actorLabel: "test",
    });
    assert.equal(
      (
        await pool.query(
          "SELECT 1 FROM account_email_tokens WHERE account_id = $1",
          [closedId],
        )
      ).rowCount,
      0,
    );
    assert.equal(
      (
        await post("/api/auth/email/confirm", {
          token: closedToken,
        })
      ).statusCode,
      400,
    );
    const closedRequest = await post("/api/auth/password/forgot", {
      email: closedEmail,
    });
    assert.deepEqual(closedRequest.json(), recoveryUnknown.json());

    const botsBefore = await pool.query<{ id: string }>(
      "SELECT id FROM accounts WHERE is_bot = TRUE",
    );
    await ensurePlayerBots();
    const bots = await pool.query<{
      id: string;
      email: string;
      email_confirmation_state: string;
    }>("SELECT id, email, email_confirmation_state FROM accounts WHERE is_bot");
    assert.equal(bots.rows.length, 5);
    for (const bot of bots.rows) {
      if (!botsBefore.rows.some((row) => row.id === bot.id)) ids.push(bot.id);
      assert.equal(bot.email_confirmation_state, "internal");
      const response = await post("/api/auth/password/forgot", {
        email: bot.email,
      });
      assert.deepEqual(response.json(), recoveryUnknown.json());
      assert.equal((await mail(bot.email, "password_reset")).length, 0);
    }
    const systemRequest = await post("/api/auth/password/forgot", {
      email: GAMBERO_EMAIL,
    });
    assert.deepEqual(systemRequest.json(), recoveryUnknown.json());
    assert.equal((await mail(GAMBERO_EMAIL, "password_reset")).length, 0);

    // Invite registration still requires and consumes an invitation.
    process.env.REGISTRATION_MODE = "invite";
    const noInvite = await post("/api/auth/register", {
      email: invitedEmail,
      password,
      acceptLegal: true,
    });
    assert.equal(noInvite.statusCode, 400);
    const invite = await createInviteCode({
      actorAccountId: null,
      actorLabel: "test",
    });
    inviteId = invite.id;
    const invited = await post("/api/auth/register", {
      email: invitedEmail,
      password,
      acceptLegal: true,
      inviteCode: invite.code,
    });
    assert.equal(invited.statusCode, 201, invited.body);
    await accountId(invitedEmail);
    assert.equal((await mail(invitedEmail, "email_confirmation")).length, 1);
    const reusedInvite = await post("/api/auth/register", {
      email: unknown,
      password,
      acceptLegal: true,
      inviteCode: invite.code,
    });
    assert.equal(reusedInvite.statusCode, 400);
    process.env.REGISTRATION_MODE = "open";

    // A delivery failure leaves the account available for a resend.
    const blockedDirectory = join(directory, "not-a-directory");
    await writeFile(blockedDirectory, "test");
    process.env.AUTH_EMAIL_LOCAL_DIRECTORY = blockedDirectory;
    const failedDelivery = await post("/api/auth/register", {
      email: unknown,
      password,
      acceptLegal: true,
    });
    assert.equal(failedDelivery.statusCode, 201, failedDelivery.body);
    await accountId(unknown);
    assert.match(failedDelivery.json().message, /could not be sent/);
    process.env.AUTH_EMAIL_LOCAL_DIRECTORY = directory;
    await post("/api/auth/email/resend", { email: unknown });
    assert.equal((await mail(unknown, "email_confirmation")).length, 1);

    const smtpUser = "smtp-user";
    const smtpPassword = "smtp-password";
    const fixture = await startSmtpFixture({
      user: smtpUser,
      password: smtpPassword,
    });
    try {
      process.env.AUTH_EMAIL_TRANSPORT = "smtp";
      process.env.AUTH_PUBLIC_URL = "https://futureh4ck.duckdns.org";
      process.env.AUTH_EMAIL_FROM = "Future Hackers <noreply@example.com>";
      process.env.AUTH_SMTP_HOST = "127.0.0.1";
      process.env.AUTH_SMTP_PORT = String(fixture.port);
      process.env.AUTH_SMTP_USER = smtpUser;
      process.env.AUTH_SMTP_PASSWORD = smtpPassword;
      process.env.AUTH_SMTP_TLS_INSECURE = "1";
      process.env.NODE_ENV = "production";
      assert.equal(getAccountEmailSettings()?.transport, "smtp");
      process.env.AUTH_PUBLIC_URL = "http://localhost:5173";
      assert.equal(getAccountEmailSettings(), null);
      process.env.AUTH_PUBLIC_URL = "https://futureh4ck.duckdns.org";
      process.env.NODE_ENV = "test";

      const smtpRegistered = await post("/api/auth/register", {
        email: smtpEmail,
        password,
        acceptLegal: true,
      });
      assert.equal(smtpRegistered.statusCode, 201, smtpRegistered.body);
      await accountId(smtpEmail);
      assert.equal(fixture.messages.length, 1);
      assert.match(fixture.messages[0]!.data, /confirm-email=/);
      assert.match(
        fixture.messages[0]!.data,
        /https:\/\/futureh4ck\.duckdns\.org\/#/,
      );
      const smtpTokenMatch = fixture.messages[0]!.data.match(
        /#confirm-email=([^\s]+)/,
      );
      assert(smtpTokenMatch?.[1], "smtp email contains a confirmation link");
      const smtpConfirmed = await post("/api/auth/email/confirm", {
        token: decodeURIComponent(smtpTokenMatch[1]),
      });
      assert.equal(smtpConfirmed.statusCode, 200, smtpConfirmed.body);
      const smtpLogin = await post("/api/auth/login", {
        email: smtpEmail,
        password,
      });
      assert.equal(smtpLogin.statusCode, 200, smtpLogin.body);
    } finally {
      await fixture.close();
      process.env.AUTH_EMAIL_TRANSPORT = "local";
      process.env.AUTH_PUBLIC_URL = "http://localhost:5173";
      process.env.NODE_ENV = "test";
      delete process.env.AUTH_SMTP_TLS_INSECURE;
    }

    // Limits apply equally to known and unknown addresses.
    const limitIp = `${ipPrefix}.250`;
    for (let i = 0; i < AUTH_RATE_LIMIT.registerMaxPerIp; i += 1) {
      const response = await post(
        "/api/auth/password/forgot",
        { email: `limit-${i}-${stamp}@example.com` },
        limitIp,
      );
      assert.equal(response.statusCode, 200);
    }
    assert.equal(
      (await post("/api/auth/password/forgot", { email: legacyEmail }, limitIp))
        .statusCode,
      429,
    );

    console.log("SMOKE OK account-email");
  } finally {
    await waitForAccountEmails();
    await app.close();
    const found = await pool.query<{ id: string }>(
      "SELECT id FROM accounts WHERE email = ANY($1::text[])",
      [emails],
    );
    for (const row of found.rows) {
      if (!ids.includes(row.id)) ids.push(row.id);
    }
    if (inviteId) {
      await pool.query("DELETE FROM invite_codes WHERE id = $1", [inviteId]);
    }
    if (ids.length) {
      await pool.query("DELETE FROM accounts WHERE id = ANY($1::uuid[])", [
        ids,
      ]);
    }
    const keys = [
      ...[...usedIps].flatMap((ip) => [
        `h4ck:auth:register:ip:${ip}`,
        `h4ck:auth:login:ip:${ip}`,
        `h4ck:auth:email:password_reset:ip:${ip}`,
        `h4ck:auth:email:email_confirmation:ip:${ip}`,
      ]),
    ];
    if (redis.status === "ready") {
      const all = await redis.keys("h4ck:auth:*");
      const matching = all.filter(
        (key) =>
          keys.includes(key) ||
          emails.some((address) => key.endsWith(`:${address}`)),
      );
      if (matching.length) await redis.del(...matching);
    }
    redis.disconnect();
    await pool.end();
    await rm(directory, { recursive: true, force: true });
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});

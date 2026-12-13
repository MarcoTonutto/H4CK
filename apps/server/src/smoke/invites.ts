/**
 * Local smoke for invite-only registration: create/list/revoke, one-time use,
 * uniform errors, existing-account login, failed-attempt limit per address.
 */
import "dotenv/config";
import {
  INVALID_INVITE_CODE_MESSAGE,
  INVITE_FAIL_LIMIT_PER_IP,
  INVITE_RATE_LIMIT_MESSAGE,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { hashPassword } from "../auth/crypto.js";
import {
  createInviteCode,
  listInviteCodes,
  revokeInviteCode,
} from "../auth/invites.js";
import { loginAccount, registerAccount } from "../auth/service.js";
import {
  adminCreateInvite,
  adminListInvites,
  grantAdminByNick,
} from "../economy/admin.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

function statusOf(err: unknown): number | null {
  if (err && typeof err === "object" && "statusCode" in err) {
    return Number((err as { statusCode: number }).statusCode);
  }
  return null;
}

async function expectInvalidInvite(fn: () => Promise<unknown>): Promise<void> {
  let caught: unknown;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  assert(caught instanceof Error, "expected an error");
  assert(
    caught.message === INVALID_INVITE_CODE_MESSAGE,
    `expected uniform invite error, got ${JSON.stringify((caught as Error).message)}`,
  );
  assert(statusOf(caught) === 400, `expected 400, got ${statusOf(caught)}`);
}

async function makeDirectAccount(
  tag: string,
  nick: string,
): Promise<{ id: string; email: string; nick: string }> {
  const stamp = `${Date.now()}`.slice(-8);
  const email = `smoke-invite-${tag}-${stamp}@example.com`;
  const passwordHash = await hashPassword("smoketest-password");
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO accounts (email, password_hash)
     VALUES ($1, $2)
     RETURNING id`,
    [email, passwordHash],
  );
  const accountId = rows[0]!.id;
  await pool.query(`INSERT INTO player_state (account_id) VALUES ($1)`, [
    accountId,
  ]);
  await pool.query(
    `INSERT INTO installed_apps (account_id, app_id, paid_price)
     VALUES ($1, 'userfaces', 0)`,
    [accountId],
  );
  await pool.query(
    `INSERT INTO userfaces_profiles (account_id, nick, nick_lower, bio)
     VALUES ($1, $2, lower($2), '')`,
    [accountId, nick],
  );
  return { id: accountId, email, nick };
}

async function main() {
  const stamp = `${Date.now()}`.slice(-6);
  const previousMode = process.env.REGISTRATION_MODE;
  const createdIds: string[] = [];
  const inviteIds: string[] = [];

  try {
    process.env.REGISTRATION_MODE = "open";
    const openUser = await registerAccount(
      `smoke-invite-open-${stamp}@example.com`,
      "smoketest-password",
      { acceptLegal: true },
    );
    createdIds.push(openUser.user.id);
    assert(openUser.user.email.includes("open"), "open registration works");

    const existingLogin = await loginAccount(
      openUser.user.email,
      "smoketest-password",
    );
    assert(existingLogin.user.id === openUser.user.id, "login without invite");

    process.env.REGISTRATION_MODE = "invite";
    const failIp = `203.0.113.${stamp.slice(-2) || "9"}`;

    await expectInvalidInvite(() =>
      registerAccount(
        `smoke-invite-missing-${stamp}@example.com`,
        "smoketest-password",
        { acceptLegal: true, clientIp: failIp },
      ),
    );

    await expectInvalidInvite(() =>
      registerAccount(
        `smoke-invite-bogus-${stamp}@example.com`,
        "smoketest-password",
        { inviteCode: "not-a-real-invite-code-value", acceptLegal: true, clientIp: failIp },
      ),
    );

    const created = await createInviteCode({
      actorAccountId: null,
      actorLabel: "cli",
    });
    inviteIds.push(created.id);
    assert(created.code.length >= 24, "invite code is long");
    assert(created.prefix === created.code.slice(0, 8), "prefix matches");
    assert(!created.code.includes(created.id), "code is not the id");

    const listedBefore = await listInviteCodes();
    const rowBefore = listedBefore.find((r) => r.id === created.id);
    assert(rowBefore?.status === "unused", "new invite is unused");
    assert(
      !JSON.stringify(rowBefore).includes(created.code),
      "list must not include the full code",
    );

    const registered = await registerAccount(
      `smoke-invite-ok-${stamp}@example.com`,
      "smoketest-password",
      { inviteCode: created.code, acceptLegal: true, clientIp: `198.51.100.${stamp.slice(-2)}` },
    );
    createdIds.push(registered.user.id);

    const listedAfter = await listInviteCodes();
    const rowAfter = listedAfter.find((r) => r.id === created.id);
    assert(rowAfter?.status === "used", "invite marked used");
    assert(
      rowAfter?.usedByEmail === registered.user.email,
      "list shows who used it",
    );

    await expectInvalidInvite(() =>
      registerAccount(
        `smoke-invite-reuse-${stamp}@example.com`,
        "smoketest-password",
        { inviteCode: created.code, acceptLegal: true, clientIp: failIp },
      ),
    );

    const toRevoke = await createInviteCode({
      actorAccountId: null,
      actorLabel: "cli",
    });
    inviteIds.push(toRevoke.id);
    const revoked = await revokeInviteCode(toRevoke.id, {
      actorAccountId: null,
      actorLabel: "cli",
    });
    assert(revoked.status === "revoked", "revoke unused invite");
    await expectInvalidInvite(() =>
      registerAccount(
        `smoke-invite-revoked-${stamp}@example.com`,
        "smoketest-password",
        { inviteCode: toRevoke.code, acceptLegal: true, clientIp: failIp },
      ),
    );

    const { rows: auditRows } = await pool.query<{
      action: string;
      detail: Record<string, unknown>;
    }>(
      `SELECT action, detail
       FROM admin_audit_log
       WHERE action IN ('create_invite', 'consume_invite', 'revoke_invite')
         AND (
           detail->>'inviteId' = $1
           OR detail->>'inviteId' = $2
         )`,
      [created.id, toRevoke.id],
    );
    const actions = new Set(auditRows.map((r) => r.action));
    assert(actions.has("create_invite"), "audit create_invite");
    assert(actions.has("consume_invite"), "audit consume_invite");
    assert(actions.has("revoke_invite"), "audit revoke_invite");
    for (const row of auditRows) {
      const blob = JSON.stringify(row.detail);
      assert(!blob.includes(created.code), "audit must not store the code");
      assert(!blob.includes(toRevoke.code), "audit must not store revoke code");
    }

    const adminNick = `InvAdm${stamp}`;
    const playerNick = `InvPly${stamp}`;
    const admin = await makeDirectAccount("adm", adminNick);
    const player = await makeDirectAccount("ply", playerNick);
    createdIds.push(admin.id, player.id);
    await grantAdminByNick(adminNick);

    let refused = false;
    try {
      await adminListInvites(player.id);
    } catch (err: unknown) {
      refused = statusOf(err) === 403;
    }
    assert(refused, "non-admin cannot list invites");

    const fromAdmin = await adminCreateInvite(admin.id);
    inviteIds.push(fromAdmin.id);
    assert(fromAdmin.code.length >= 24, "admin generate returns code once");
    const adminList = await adminListInvites(admin.id);
    assert(
      adminList.some((r) => r.id === fromAdmin.id && r.status === "unused"),
      "admin list includes new unused invite",
    );

    const limitIp = `192.0.2.${stamp.slice(-2) || "7"}`;
    for (let i = 0; i < INVITE_FAIL_LIMIT_PER_IP; i += 1) {
      await expectInvalidInvite(() =>
        registerAccount(
          `smoke-invite-rl-${stamp}-${i}@example.com`,
          "smoketest-password",
          { inviteCode: "zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz", acceptLegal: true, clientIp: limitIp },
        ),
      );
    }
    let limited: unknown;
    try {
      await registerAccount(
        `smoke-invite-rl-over-${stamp}@example.com`,
        "smoketest-password",
        { inviteCode: "zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz", acceptLegal: true, clientIp: limitIp },
      );
    } catch (err) {
      limited = err;
    }
    assert(limited instanceof Error, "rate limit throws");
    assert(
      (limited as Error).message === INVITE_RATE_LIMIT_MESSAGE,
      "rate limit message is uniform and not about a specific code",
    );
    assert(statusOf(limited) === 429, "rate limit is 429");

    console.log("SMOKE OK: invites");
  } finally {
    if (previousMode === undefined) {
      delete process.env.REGISTRATION_MODE;
    } else {
      process.env.REGISTRATION_MODE = previousMode;
    }
    if (inviteIds.length > 0) {
      await pool.query(`DELETE FROM invite_codes WHERE id = ANY($1::uuid[])`, [
        inviteIds,
      ]);
    }
    if (createdIds.length > 0) {
      await pool.query(`DELETE FROM accounts WHERE id = ANY($1::uuid[])`, [
        createdIds,
      ]);
    }
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});

/**
 * First-run OS setup: register creates account + UserFaces atomically,
 * stamps os_first_install_completed_at, starts Gambero onboarding.
 * Existing stamped accounts must not look like they need setup again.
 */
import "dotenv/config";
import {
  LEGAL_PRIVACY_VERSION,
  LEGAL_TERMS_VERSION,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import {
  AUTH_GENERIC_ERROR,
  loginAccount,
  registerAccount,
} from "../auth/service.js";
import { parseRegisterBody } from "../auth/registerValidation.js";
import { SocialError } from "../social/errors.js";
import { getProfileByAccountId } from "../social/profile.js";
import { ensureGamberoSeeded } from "../gambero/service.js";
import { query } from "../db/pool.js";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`SMOKE FAIL: ${msg}`);
}

function statusOf(err: unknown): number {
  if (err && typeof err === "object" && "statusCode" in err) {
    return Number((err as { statusCode: number }).statusCode);
  }
  return 0;
}

async function main() {
  await ensureGamberoSeeded();
  const stamp = Date.now();
  const email = `smoke-osfi-${stamp}@example.com`;
  const password = "smoketest-password";
  const nick = `OsFi${stamp.toString(36).slice(-8)}`;
  const emails: string[] = [email];

  try {
    const created = await registerAccount(email, password, {
      acceptLegal: true,
      nick,
      bio: "First install smoke",
      avatarId: "hacker-01",
    });
    assert(created.user.email === email, "register returns email");
    assert(
      created.user.needsOsFirstInstall === false,
      "first install is complete after register with nick",
    );

    const account = await query<{
      os_first_install_completed_at: Date | null;
      terms_version: string;
      privacy_version: string;
    }>(
      `SELECT os_first_install_completed_at, terms_version, privacy_version
       FROM accounts WHERE id = $1`,
      [created.user.id],
    );
    assert(
      account.rows[0]?.os_first_install_completed_at != null,
      "os_first_install_completed_at stamped",
    );
    assert(
      account.rows[0]?.terms_version === LEGAL_TERMS_VERSION,
      "terms version stored",
    );
    assert(
      account.rows[0]?.privacy_version === LEGAL_PRIVACY_VERSION,
      "privacy version stored",
    );

    const profile = await getProfileByAccountId(created.user.id);
    assert(profile?.nick === nick, "UserFaces profile created with nick");
    assert(profile?.avatarId === "hacker-01", "avatar saved");

    const onboarding = await query<{ step: string }>(
      `SELECT step FROM gambero_onboarding WHERE account_id = $1`,
      [created.user.id],
    );
    assert(onboarding.rows[0]?.step === "work", "Gambero tutorial started");

    const login = await loginAccount(email, password);
    assert(login.user.id === created.user.id, "normal login works");
    assert(
      login.user.needsOsFirstInstall === false,
      "login never needs first install again",
    );

    let taken: unknown;
    try {
      const otherEmail = `smoke-osfi-b-${stamp}@example.com`;
      emails.push(otherEmail);
      await registerAccount(otherEmail, password, {
        acceptLegal: true,
        nick,
        avatarId: "classic-02",
      });
    } catch (err) {
      taken = err;
    }
    assert(taken instanceof SocialError, "duplicate nick is SocialError");
    assert(statusOf(taken) === 409, "duplicate nick is 409");
    assert(
      taken instanceof Error && taken.message === "Nick already taken",
      "duplicate nick message",
    );

    let dupEmail: unknown;
    try {
      await registerAccount(email, password, {
        acceptLegal: true,
        nick: `OsFiX${stamp.toString(36).slice(-7)}`,
      });
    } catch (err) {
      dupEmail = err;
    }
    assert(dupEmail instanceof Error, "duplicate email refused");
    assert(statusOf(dupEmail) === 400, "duplicate email is 400");
    assert(
      dupEmail instanceof Error && dupEmail.message === AUTH_GENERIC_ERROR,
      "duplicate email stays generic",
    );

    // Migration 083 backfill is idempotent: anyone already present is stamped.
    await query(
      `UPDATE accounts
       SET os_first_install_completed_at = COALESCE(os_first_install_completed_at, created_at, now())
       WHERE os_first_install_completed_at IS NULL
         AND id <> $1`,
      [created.user.id],
    );
    const leftover = await query<{ n: string }>(
      `SELECT COUNT(*)::text AS n
       FROM accounts a
       JOIN userfaces_profiles p ON p.account_id = a.id
       WHERE a.is_npc = FALSE
         AND a.anonymized_at IS NULL
         AND a.os_first_install_completed_at IS NULL`,
    );
    assert(
      Number(leftover.rows[0]?.n) === 0,
      "players with UserFaces profiles are stamped complete",
    );

    const spacedEmail = parseRegisterBody({
      email: `  spaced-${stamp}@example.com  `,
      password: "Sym Pass!9",
      nick: "  SpaceNick  ",
      acceptLegal: true,
      avatarId: null,
    });
    assert(spacedEmail.ok, "spaced email/nick parse after trim");
    if (spacedEmail.ok) {
      assert(
        spacedEmail.data.email === `spaced-${stamp}@example.com`,
        "email trimmed",
      );
      assert(spacedEmail.data.nick === "SpaceNick", "nick trimmed");
      assert(spacedEmail.data.password === "Sym Pass!9", "password kept");
    }
    const missingNick = parseRegisterBody({
      email: `nonick-${stamp}@example.com`,
      password: "smoketest-password",
      acceptLegal: true,
    });
    assert(!missingNick.ok, "missing nick fails parse");
    assert(
      !missingNick.ok && missingNick.error !== AUTH_GENERIC_ERROR,
      "missing nick is not masked as Invalid email or password",
    );

    const spacedCreated = await registerAccount(
      `  spaced-${stamp}@example.com  `,
      "Sym Pass!9",
      {
        acceptLegal: true,
        nick: "SpaceNick",
        avatarId: "office-01",
      },
    );
    emails.push(`spaced-${stamp}@example.com`);
    assert(
      spacedCreated.user.email === `spaced-${stamp}@example.com`,
      "register trims email in service too",
    );

    console.log("SMOKE OK os-first-install");
  } finally {
    for (const e of emails) {
      await pool.query(`DELETE FROM accounts WHERE email = $1`, [e]);
    }
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

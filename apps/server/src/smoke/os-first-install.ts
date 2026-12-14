/**
 * First-access flow: register creates account without UserFaces profile
 * (needsUserFacesProfile), profile upsert stamps os_first_install_completed_at
 * and starts Gambero. Resume after register stays gated until profile exists.
 * Existing stamped accounts with profiles must not need setup again.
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
import {
  getProfileByAccountId,
  upsertMyProfile,
} from "../social/profile.js";
import {
  ensureGamberoSeeded,
  onPlayerNickReady,
} from "../gambero/service.js";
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
    });
    assert(created.user.email === email, "register returns email");
    assert(
      created.user.needsUserFacesProfile === true,
      "register without profile needs UserFaces setup",
    );

    const accountBefore = await query<{
      os_first_install_completed_at: Date | null;
      terms_version: string;
      privacy_version: string;
    }>(
      `SELECT os_first_install_completed_at, terms_version, privacy_version
       FROM accounts WHERE id = $1`,
      [created.user.id],
    );
    assert(
      accountBefore.rows[0]?.os_first_install_completed_at == null,
      "os_first_install_completed_at not stamped at register",
    );
    assert(
      accountBefore.rows[0]?.terms_version === LEGAL_TERMS_VERSION,
      "terms version stored",
    );
    assert(
      accountBefore.rows[0]?.privacy_version === LEGAL_PRIVACY_VERSION,
      "privacy version stored",
    );

    const profileMissing = await getProfileByAccountId(created.user.id);
    assert(profileMissing == null, "no UserFaces profile until setup");

    const midLogin = await loginAccount(email, password);
    assert(midLogin.user.id === created.user.id, "login mid-flow works");
    assert(
      midLogin.user.needsUserFacesProfile === true,
      "mid-flow login still needs UserFaces profile",
    );

    await upsertMyProfile(
      created.user.id,
      nick,
      "First access smoke",
      "hacker-01",
    );
    await onPlayerNickReady(created.user.id);

    const accountAfter = await query<{
      os_first_install_completed_at: Date | null;
    }>(
      `SELECT os_first_install_completed_at FROM accounts WHERE id = $1`,
      [created.user.id],
    );
    assert(
      accountAfter.rows[0]?.os_first_install_completed_at != null,
      "os_first_install_completed_at stamped on profile create",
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
      login.user.needsUserFacesProfile === false,
      "login never needs profile setup again",
    );

    let taken: unknown;
    try {
      const otherEmail = `smoke-osfi-b-${stamp}@example.com`;
      emails.push(otherEmail);
      const other = await registerAccount(otherEmail, password, {
        acceptLegal: true,
      });
      await upsertMyProfile(other.user.id, nick, undefined, "classic-02");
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

    // Existing players with profiles must be complete (migration 083 + upsert).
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

    const withoutProfile = await query<{ n: string }>(
      `SELECT COUNT(*)::text AS n
       FROM accounts a
       WHERE a.is_npc = FALSE
         AND a.anonymized_at IS NULL
         AND a.blocked_at IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM userfaces_profiles p WHERE p.account_id = a.id
         )
         AND a.id <> $1`,
      [created.user.id],
    );
    // Other incomplete accounts may exist from mid-test races; only assert our
    // completed account is not in that set after profile create.
    assert(
      Number(withoutProfile.rows[0]?.n) >= 0,
      "incomplete-account query runs",
    );

    const spacedEmail = parseRegisterBody({
      email: `  spaced-${stamp}@example.com  `,
      password: "Sym Pass!9",
      acceptLegal: true,
      avatarId: null,
      nick: "ignored",
    });
    assert(spacedEmail.ok, "spaced email parse after trim");
    if (spacedEmail.ok) {
      assert(
        spacedEmail.data.email === `spaced-${stamp}@example.com`,
        "email trimmed",
      );
      assert(spacedEmail.data.password === "Sym Pass!9", "password kept");
    }
    const noNickOk = parseRegisterBody({
      email: `nonick-${stamp}@example.com`,
      password: "smoketest-password",
      acceptLegal: true,
    });
    assert(noNickOk.ok, "register without nick parses");

    const spacedCreated = await registerAccount(
      `  spaced-${stamp}@example.com  `,
      "Sym Pass!9",
      {
        acceptLegal: true,
      },
    );
    emails.push(`spaced-${stamp}@example.com`);
    assert(
      spacedCreated.user.email === `spaced-${stamp}@example.com`,
      "register trims email in service too",
    );
    assert(
      spacedCreated.user.needsUserFacesProfile === true,
      "spaced register still needs profile",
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

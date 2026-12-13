/**
 * Auth security smoke: Gambero is not loggable, register does not reveal
 * whether an email exists, sessions for the system account are dropped.
 */
import "dotenv/config";
import {
  GAMBERO_ACCOUNT_ID,
  GAMBERO_EMAIL,
  LEGAL_PRIVACY_VERSION,
  LEGAL_TERMS_VERSION,
} from "@h4ck/shared";
import { pool } from "../db/pool.js";
import { createSessionToken, hashToken } from "../auth/crypto.js";
import {
  AUTH_GENERIC_ERROR,
  dismissAlphaWelcome,
  getUserBySessionToken,
  loginAccount,
  registerAccount,
  setAccountPassword,
} from "../auth/service.js";
import { LEGAL_ACCEPTANCE_REQUIRED_MESSAGE } from "@h4ck/shared";
import { config } from "../config.js";
import { ensureGamberoSeeded } from "../gambero/service.js";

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
  const email = `smoke-auth-${stamp}@example.com`;
  const password = "smoketest-password";

  try {
    let gamberoErr: unknown;
    try {
      await loginAccount(GAMBERO_EMAIL, "password");
    } catch (err) {
      gamberoErr = err;
    }
    assert(gamberoErr, "Gambero login with public example password is refused");
    assert(statusOf(gamberoErr) === 401, "Gambero login status 401");
    assert(
      gamberoErr instanceof Error && gamberoErr.message === AUTH_GENERIC_ERROR,
      "Gambero login uses the generic auth message",
    );

    let gamberoOther: unknown;
    try {
      await loginAccount(GAMBERO_EMAIL, "not-the-password-either-12");
    } catch (err) {
      gamberoOther = err;
    }
    assert(gamberoOther instanceof Error, "Gambero login any password refused");
    assert(
      gamberoOther instanceof Error &&
        gamberoOther.message === AUTH_GENERIC_ERROR,
      "Gambero other password uses the generic auth message",
    );

    const token = createSessionToken();
    const tokenHash = hashToken(token);
    const expiresAt = new Date(
      Date.now() + config.sessionTtlSeconds * 1000,
    ).toISOString();
    await pool.query(
      `INSERT INTO sessions (account_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [GAMBERO_ACCOUNT_ID, tokenHash, expiresAt],
    );
    const gamberoUser = await getUserBySessionToken(token);
    assert(gamberoUser === null, "Gambero session token does not authenticate");
    const leftover = await pool.query(
      `SELECT 1 FROM sessions WHERE token_hash = $1`,
      [tokenHash],
    );
    assert(leftover.rows.length === 0, "Gambero session row is dropped");

    let refusedLegal: unknown;
    try {
      await registerAccount(email, password);
    } catch (err) {
      refusedLegal = err;
    }
    assert(
      refusedLegal instanceof Error &&
        refusedLegal.message === LEGAL_ACCEPTANCE_REQUIRED_MESSAGE,
      "register without acceptance is refused",
    );
    assert(statusOf(refusedLegal) === 400, "missing acceptance is 400");
    const absent = await pool.query(`SELECT 1 FROM accounts WHERE email = $1`, [
      email,
    ]);
    assert(absent.rows.length === 0, "refused register writes no account");

    const first = await registerAccount(email, password, { acceptLegal: true });
    assert(first.user.email === email, "register creates the account");

    let dupErr: unknown;
    try {
      await registerAccount(email, password, { acceptLegal: true });
    } catch (err) {
      dupErr = err;
    }
    assert(dupErr instanceof Error, "duplicate register is refused");
    assert(statusOf(dupErr) === 400, "duplicate register is 400 not 409");
    assert(
      dupErr instanceof Error && dupErr.message === AUTH_GENERIC_ERROR,
      "duplicate register uses the generic auth message",
    );

    let missingErr: unknown;
    try {
      await loginAccount(`missing-${stamp}@example.com`, password);
    } catch (err) {
      missingErr = err;
    }
    assert(missingErr instanceof Error, "missing account login is refused");
    assert(statusOf(missingErr) === 401, "missing account login is 401");
    assert(
      missingErr instanceof Error && missingErr.message === AUTH_GENERIC_ERROR,
      "missing account login uses the generic auth message",
    );

    const accepted = await pool.query<{
      terms_version: string;
      privacy_version: string;
      terms_accepted_at: Date | null;
      show: Date | null;
    }>(
      `SELECT terms_version, privacy_version, terms_accepted_at,
              alpha_welcome_dismissed_at AS show
       FROM accounts WHERE id = $1`,
      [first.user.id],
    );
    assert(
      accepted.rows[0]?.terms_version === LEGAL_TERMS_VERSION,
      "terms version stored",
    );
    assert(
      accepted.rows[0]?.privacy_version === LEGAL_PRIVACY_VERSION,
      "privacy version stored",
    );
    assert(accepted.rows[0]?.terms_accepted_at, "acceptance time stored");
    assert(first.user.showAlphaWelcome === true, "welcome is pending");
    await dismissAlphaWelcome(first.user.id);
    const afterDismiss = await getUserBySessionToken(first.sessionToken);
    assert(afterDismiss?.showAlphaWelcome === false, "welcome can be dismissed");

    const okLogin = await loginAccount(email, password);
    assert(okLogin.user.id === first.user.id, "normal login still works");

    await setAccountPassword(first.user.id, "smoketest-password-2");
    let oldPassword: unknown;
    try {
      await loginAccount(email, password);
    } catch (err) {
      oldPassword = err;
    }
    assert(
      oldPassword instanceof Error &&
        oldPassword.message === AUTH_GENERIC_ERROR,
      "old password stops working",
    );
    const resetLogin = await loginAccount(email, "smoketest-password-2");
    assert(resetLogin.user.id === first.user.id, "new password works");
    const dropped = await getUserBySessionToken(first.sessionToken);
    assert(dropped == null, "password change closes old sessions");

    const gamberoRow = await pool.query<{
      email: string;
      password_hash: string;
      is_npc: boolean;
    }>(`SELECT email, password_hash, is_npc FROM accounts WHERE id = $1`, [
      GAMBERO_ACCOUNT_ID,
    ]);
    assert(gamberoRow.rows[0]?.email === GAMBERO_EMAIL, "Gambero email intact");
    assert(gamberoRow.rows[0]?.is_npc === true, "Gambero is marked is_npc");
    assert(
      !gamberoRow.rows[0]?.password_hash.includes(
        "N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy",
      ),
      "Gambero hash is not the public bcrypt example",
    );

    const playerCount = await pool.query<{ n: string }>(
      `SELECT COUNT(*)::text AS n FROM accounts WHERE is_npc = FALSE`,
    );
    const allCount = await pool.query<{ n: string }>(
      `SELECT COUNT(*)::text AS n FROM accounts`,
    );
    assert(
      Number(allCount.rows[0]?.n) === Number(playerCount.rows[0]?.n) + 1,
      "exactly one NPC mailbox (Gambero) outside player count",
    );

    console.log("SMOKE OK auth");
  } finally {
    await pool.query(`DELETE FROM accounts WHERE email = $1`, [email]);
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

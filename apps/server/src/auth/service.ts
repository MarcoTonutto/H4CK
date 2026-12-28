import type { AuthUserPublic } from "@h4ck/shared";
import {
  GAMBERO_ACCOUNT_ID,
  GAMBERO_EMAIL,
  LEGAL_ACCEPTANCE_REQUIRED_MESSAGE,
  LEGAL_PRIVACY_VERSION,
  LEGAL_TERMS_VERSION,
} from "@h4ck/shared";
import { config } from "../config.js";
import { emailConfirmationBlocksAccess } from "./accountEmailDelivery.js";
import { pool, query } from "../db/pool.js";
import {
  createSessionToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from "./crypto.js";
import {
  assertInviteAttemptAllowed,
  isInvalidInviteError,
  lockUnusedInvite,
  markInviteUsed,
  recordInviteFailure,
} from "./invites.js";

export const AUTH_GENERIC_ERROR = "Invalid email or password";

/**
 * Valid bcrypt digest used only so a missing account still pays the compare
 * cost. The matching secret was discarded at generation.
 */
const DUMMY_PASSWORD_HASH =
  "$2a$10$Fs0eC/sgv4RW.9JyqZ2QKeGQyEMQSuBH2tk/9ZA4Q93GQlFZUmIeq";

function isSystemAccount(
  account: Pick<AccountRow, "id" | "email" | "is_npc">,
): boolean {
  return (
    account.is_npc === true ||
    account.id === GAMBERO_ACCOUNT_ID ||
    (account.email ?? "").trim().toLowerCase() === GAMBERO_EMAIL
  );
}

function authDenied(): never {
  throw Object.assign(new Error(AUTH_GENERIC_ERROR), { statusCode: 401 });
}

interface AccountRow {
  id: string;
  email: string | null;
  password_hash: string;
  created_at: Date;
  is_admin: boolean;
  blocked_at: Date | null;
  is_npc: boolean;
  alpha_welcome_dismissed_at: Date | null;
  os_first_install_completed_at: Date | null;
  anonymized_at: Date | null;
  email_confirmation_state: string;
}

const ACCOUNT_RETURNING = `id, email, password_hash, created_at, is_admin, blocked_at, is_npc, alpha_welcome_dismissed_at, os_first_install_completed_at, anonymized_at, email_confirmation_state`;

export const EMAIL_CONFIRMATION_REQUIRED_MESSAGE =
  "Confirm your email address before logging in.";

async function accountHasUserFacesProfile(accountId: string): Promise<boolean> {
  const { rows } = await query<{ ok: number }>(
    `SELECT 1 AS ok FROM userfaces_profiles WHERE account_id = $1 LIMIT 1`,
    [accountId],
  );
  return rows.length > 0;
}

async function toPublic(row: AccountRow): Promise<AuthUserPublic> {
  const hasProfile = await accountHasUserFacesProfile(row.id);
  return {
    id: row.id,
    email: row.email ?? "",
    createdAt: row.created_at.toISOString(),
    isAdmin: Boolean(row.is_admin),
    showAlphaWelcome: row.alpha_welcome_dismissed_at == null,
    // CHOICE: no userfaces_profiles row until after OS boot + profile setup.
    needsUserFacesProfile: !hasProfile,
  };
}

export type RegisterAccountOpts = {
  inviteCode?: string;
  clientIp?: string;
  acceptLegal?: boolean;
  requireEmailConfirmation?: boolean;
};

/**
 * Create account + legal + invite. Public registration waits for email
 * confirmation and does not create a session. Does not create a UserFaces
 * profile (public name comes after OS boot on the client).
 */
export async function registerAccount(
  email: string,
  password: string,
  opts: RegisterAccountOpts & { requireEmailConfirmation: true },
): Promise<{ user: AuthUserPublic; sessionToken: null }>;
export async function registerAccount(
  email: string,
  password: string,
  opts?: RegisterAccountOpts,
): Promise<{ user: AuthUserPublic; sessionToken: string }>;
export async function registerAccount(
  email: string,
  password: string,
  opts?: RegisterAccountOpts,
): Promise<{ user: AuthUserPublic; sessionToken: string | null }> {
  const normalized = email.trim().toLowerCase();
  if (
    !normalized ||
    !password ||
    password.length < 8 ||
    normalized === GAMBERO_EMAIL
  ) {
    throw Object.assign(new Error(AUTH_GENERIC_ERROR), {
      statusCode: 400,
    });
  }
  if (opts?.acceptLegal !== true) {
    throw Object.assign(new Error(LEGAL_ACCEPTANCE_REQUIRED_MESSAGE), {
      statusCode: 400,
      code: "LEGAL_ACCEPTANCE_REQUIRED",
    });
  }

  const passwordHash = await hashPassword(password);
  const inviteRequired = config.registrationMode === "invite";
  const clientIp = opts?.clientIp ?? "unknown";

  if (inviteRequired) {
    await assertInviteAttemptAllowed(clientIp);
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    let lockedInvite: { inviteId: string; prefix: string } | null = null;
    if (inviteRequired) {
      lockedInvite = await lockUnusedInvite(client, opts?.inviteCode);
    }

    const { rows } = await client.query<AccountRow>(
      `INSERT INTO accounts (
         email, password_hash, is_npc,
         terms_accepted_at, terms_version, privacy_version,
         email_confirmation_state
       )
       VALUES ($1, $2, FALSE, now(), $3, $4, $5)
       RETURNING ${ACCOUNT_RETURNING}`,
      [
        normalized,
        passwordHash,
        LEGAL_TERMS_VERSION,
        LEGAL_PRIVACY_VERSION,
        opts?.requireEmailConfirmation ? "pending" : "internal",
      ],
    );
    const account = rows[0];
    if (!account) {
      throw Object.assign(new Error("Failed to create account"), {
        statusCode: 500,
      });
    }

    await client.query(
      `INSERT INTO player_state (account_id) VALUES ($1)
       ON CONFLICT DO NOTHING`,
      [account.id],
    );

    // UserFaces app is preinstalled; the public profile is created later.
    await client.query(
      `INSERT INTO installed_apps (account_id, app_id, paid_price)
       VALUES ($1, 'userfaces', 0)
       ON CONFLICT DO NOTHING`,
      [account.id],
    );

    if (lockedInvite) {
      await markInviteUsed(
        client,
        lockedInvite.inviteId,
        account.id,
        lockedInvite.prefix,
      );
    }

    let sessionToken: string | null = null;
    if (!opts?.requireEmailConfirmation) {
      sessionToken = createSessionToken();
      const tokenHash = hashToken(sessionToken);
      const expiresAt = new Date(
        Date.now() + config.sessionTtlSeconds * 1000,
      ).toISOString();
      await client.query(
        `INSERT INTO sessions (account_id, token_hash, expires_at)
         VALUES ($1, $2, $3)`,
        [account.id, tokenHash, expiresAt],
      );
    }

    await client.query("COMMIT");
    return { user: await toPublic(account), sessionToken };
  } catch (err: unknown) {
    await client.query("ROLLBACK");
    if (inviteRequired && isInvalidInviteError(err)) {
      await recordInviteFailure(clientIp);
    }
    const code =
      err && typeof err === "object" && "code" in err
        ? String((err as { code: string }).code)
        : "";
    if (code === "23505") {
      throw Object.assign(new Error(AUTH_GENERIC_ERROR), {
        statusCode: 400,
      });
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function loginAccount(
  email: string,
  password: string,
): Promise<{ user: AuthUserPublic; sessionToken: string }> {
  const normalized = email.trim().toLowerCase();
  const { rows } = await query<AccountRow>(
    `SELECT ${ACCOUNT_RETURNING}
     FROM accounts WHERE email = $1`,
    [normalized],
  );
  const account = rows[0];
  if (!account) {
    await verifyPassword(password, DUMMY_PASSWORD_HASH);
    authDenied();
  }

  const ok = await verifyPassword(password, account.password_hash);
  if (!ok || isSystemAccount(account)) {
    authDenied();
  }

  if (account.anonymized_at) {
    authDenied();
  }

  if (account.blocked_at) {
    throw Object.assign(new Error("This account is blocked"), {
      statusCode: 403,
    });
  }

  const sessionToken = await createSession(account);
  return { user: await toPublic(account), sessionToken };
}

async function createSession(verified: AccountRow): Promise<string> {
  const accountId = verified.id;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Serialize with password resets and account closure.
    const { rows } = await client.query<AccountRow>(
      `SELECT ${ACCOUNT_RETURNING} FROM accounts WHERE id = $1 FOR UPDATE`,
      [accountId],
    );
    const account = rows[0];
    if (
      !account ||
      isSystemAccount(account) ||
      account.anonymized_at ||
      account.password_hash !== verified.password_hash
    ) {
      authDenied();
    }
    if (account.blocked_at) {
      throw Object.assign(new Error("This account is blocked"), {
        statusCode: 403,
      });
    }
    if (emailConfirmationBlocksAccess(account.email_confirmation_state)) {
      throw Object.assign(new Error(EMAIL_CONFIRMATION_REQUIRED_MESSAGE), {
        statusCode: 403,
        code: "EMAIL_CONFIRMATION_REQUIRED",
      });
    }
    const token = createSessionToken();
    const expiresAt = new Date(
      Date.now() + config.sessionTtlSeconds * 1000,
    ).toISOString();
    await client.query(
      `INSERT INTO sessions (account_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [accountId, hashToken(token), expiresAt],
    );
    await client.query("COMMIT");
    return token;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function getUserBySessionToken(
  token: string | undefined,
): Promise<AuthUserPublic | null> {
  if (!token) return null;
  const tokenHash = hashToken(token);
  const { rows } = await query<AccountRow>(
    `SELECT a.id, a.email, a.password_hash, a.created_at, a.is_admin, a.blocked_at,
            a.is_npc, a.alpha_welcome_dismissed_at, a.os_first_install_completed_at,
            a.anonymized_at, a.email_confirmation_state
     FROM sessions s
     JOIN accounts a ON a.id = s.account_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [tokenHash],
  );
  const account = rows[0];
  if (!account) return null;
  if (
    account.blocked_at ||
    account.anonymized_at ||
    isSystemAccount(account) ||
    emailConfirmationBlocksAccess(account.email_confirmation_state)
  ) {
    // Drop the stale session so a blocked or system account cannot keep playing.
    await query(`DELETE FROM sessions WHERE token_hash = $1`, [tokenHash]);
    return null;
  }
  return await toPublic(account);
}

export { accountHasUserFacesProfile };

/**
 * Manual password change. No email is sent. Existing sessions are closed.
 * Closed accounts and the system account are refused.
 */
export async function setAccountPassword(
  accountId: string,
  password: string,
): Promise<void> {
  if (password.length < 8 || password.length > 128) {
    throw Object.assign(new Error("Password must be 8 to 128 characters."), {
      statusCode: 400,
    });
  }
  if (accountId === GAMBERO_ACCOUNT_ID) {
    throw Object.assign(new Error("This account cannot be changed"), {
      statusCode: 400,
    });
  }
  const hash = await hashPassword(password);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rowCount } = await client.query(
      `UPDATE accounts
       SET password_hash = $2, updated_at = now()
       WHERE id = $1
         AND anonymized_at IS NULL
         AND is_npc = FALSE`,
      [accountId, hash],
    );
    if (!rowCount) {
      throw Object.assign(new Error("Account cannot take a new password"), {
        statusCode: 400,
      });
    }
    await client.query(`DELETE FROM sessions WHERE account_id = $1`, [
      accountId,
    ]);
    await client.query(
      `DELETE FROM account_email_tokens
       WHERE account_id = $1 AND purpose = 'password_reset'`,
      [accountId],
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function dismissAlphaWelcome(accountId: string): Promise<void> {
  await query(
    `UPDATE accounts
     SET alpha_welcome_dismissed_at = COALESCE(alpha_welcome_dismissed_at, now()),
         updated_at = now()
     WHERE id = $1`,
    [accountId],
  );
}

export async function destroySession(token: string | undefined): Promise<void> {
  if (!token) return;
  await query(`DELETE FROM sessions WHERE token_hash = $1`, [hashToken(token)]);
}

/**
 * OAuth hooks — Google / Apple to be wired later (day-1 decision).
 * Keep sub columns on accounts; these stubs document the extension points.
 */
export async function linkGoogleSub(
  _accountId: string,
  _googleSub: string,
): Promise<void> {
  throw Object.assign(new Error("Google OAuth not implemented yet"), {
    statusCode: 501,
  });
}

export async function linkAppleSub(
  _accountId: string,
  _appleSub: string,
): Promise<void> {
  throw Object.assign(new Error("Apple OAuth not implemented yet"), {
    statusCode: 501,
  });
}

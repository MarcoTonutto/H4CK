import type { AuthUserPublic } from "@h4ck/shared";
import {
  GAMBERO_ACCOUNT_ID,
  GAMBERO_EMAIL,
  LEGAL_ACCEPTANCE_REQUIRED_MESSAGE,
  LEGAL_PRIVACY_VERSION,
  LEGAL_TERMS_VERSION,
} from "@h4ck/shared";
import { config } from "../config.js";
import { pool, query } from "../db/pool.js";
import { onPlayerNickReady } from "../gambero/service.js";
import { SocialError } from "../social/errors.js";
import { upsertProfileWithClient } from "../social/profile.js";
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
}

const ACCOUNT_RETURNING = `id, email, password_hash, created_at, is_admin, blocked_at, is_npc, alpha_welcome_dismissed_at, os_first_install_completed_at, anonymized_at`;

function toPublic(row: AccountRow): AuthUserPublic {
  return {
    id: row.id,
    email: row.email ?? "",
    createdAt: row.created_at.toISOString(),
    isAdmin: Boolean(row.is_admin),
    showAlphaWelcome: row.alpha_welcome_dismissed_at == null,
    needsOsFirstInstall: row.os_first_install_completed_at == null,
  };
}

export type RegisterAccountOpts = {
  inviteCode?: string;
  clientIp?: string;
  acceptLegal?: boolean;
  /**
   * CHOICE: when set, UserFaces profile is created in the same transaction
   * as the account (no half-created players). Public register requires this.
   */
  nick?: string;
  bio?: string;
  avatarId?: string | null;
};

export async function registerAccount(
  email: string,
  password: string,
  opts?: RegisterAccountOpts,
): Promise<{ user: AuthUserPublic; sessionToken: string }> {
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
  const createProfile = typeof opts?.nick === "string" && opts.nick.trim().length > 0;

  if (inviteRequired) {
    await assertInviteAttemptAllowed(clientIp);
  }

  const client = await pool.connect();
  let createdAccountId: string | null = null;
  let startedOnboarding = false;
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
         os_first_install_completed_at
       )
       VALUES (
         $1, $2, FALSE, now(), $3, $4,
         CASE WHEN $5::boolean THEN now() ELSE NULL END
       )
       RETURNING ${ACCOUNT_RETURNING}`,
      [
        normalized,
        passwordHash,
        LEGAL_TERMS_VERSION,
        LEGAL_PRIVACY_VERSION,
        createProfile,
      ],
    );
    const account = rows[0];
    if (!account) {
      throw Object.assign(new Error("Failed to create account"), {
        statusCode: 500,
      });
    }
    createdAccountId = account.id;

    await client.query(
      `INSERT INTO player_state (account_id) VALUES ($1)
       ON CONFLICT DO NOTHING`,
      [account.id],
    );

    // UserFaces is preinstalled for every new account
    await client.query(
      `INSERT INTO installed_apps (account_id, app_id, paid_price)
       VALUES ($1, 'userfaces', 0)
       ON CONFLICT DO NOTHING`,
      [account.id],
    );

    if (createProfile) {
      await upsertProfileWithClient(
        client,
        account.id,
        opts!.nick!,
        opts?.bio,
        opts?.avatarId,
      );
    }

    if (lockedInvite) {
      await markInviteUsed(
        client,
        lockedInvite.inviteId,
        account.id,
        lockedInvite.prefix,
      );
    }

    const sessionToken = createSessionToken();
    const tokenHash = hashToken(sessionToken);
    const expiresAt = new Date(
      Date.now() + config.sessionTtlSeconds * 1000,
    ).toISOString();
    await client.query(
      `INSERT INTO sessions (account_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [account.id, tokenHash, expiresAt],
    );

    await client.query("COMMIT");
    startedOnboarding = createProfile;

    if (startedOnboarding && createdAccountId) {
      try {
        await onPlayerNickReady(createdAccountId);
      } catch {
        /* Tutorial catch-up retries from UserFaces / gambero routes. */
      }
    }

    return { user: toPublic(account), sessionToken };
  } catch (err: unknown) {
    await client.query("ROLLBACK");
    if (inviteRequired && isInvalidInviteError(err)) {
      await recordInviteFailure(clientIp);
    }
    if (err instanceof SocialError) {
      throw err;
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

  const sessionToken = await createSession(account.id);
  return { user: toPublic(account), sessionToken };
}

async function createSession(accountId: string): Promise<string> {
  const { rows } = await query<{ is_npc: boolean }>(
    `SELECT is_npc FROM accounts WHERE id = $1`,
    [accountId],
  );
  if (
    accountId === GAMBERO_ACCOUNT_ID ||
    rows[0]?.is_npc === true
  ) {
    authDenied();
  }
  const token = createSessionToken();
  const tokenHash = hashToken(token);
  const expiresAt = new Date(
    Date.now() + config.sessionTtlSeconds * 1000,
  ).toISOString();

  await query(
    `INSERT INTO sessions (account_id, token_hash, expires_at)
     VALUES ($1, $2, $3)`,
    [accountId, tokenHash, expiresAt],
  );

  return token;
}

export async function getUserBySessionToken(
  token: string | undefined,
): Promise<AuthUserPublic | null> {
  if (!token) return null;
  const tokenHash = hashToken(token);
  const { rows } = await query<AccountRow>(
    `SELECT a.id, a.email, a.password_hash, a.created_at, a.is_admin, a.blocked_at,
            a.is_npc, a.alpha_welcome_dismissed_at, a.os_first_install_completed_at,
            a.anonymized_at
     FROM sessions s
     JOIN accounts a ON a.id = s.account_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [tokenHash],
  );
  const account = rows[0];
  if (!account) return null;
  if (account.blocked_at || account.anonymized_at || isSystemAccount(account)) {
    // Drop the stale session so a blocked or system account cannot keep playing.
    await query(`DELETE FROM sessions WHERE token_hash = $1`, [tokenHash]);
    return null;
  }
  return toPublic(account);
}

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
  const { rowCount } = await query(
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
  await query(`DELETE FROM sessions WHERE account_id = $1`, [accountId]);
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

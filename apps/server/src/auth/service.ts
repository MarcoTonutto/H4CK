import type { AuthUserPublic } from "@h4ck/shared";
import { config } from "../config.js";
import { query } from "../db/pool.js";
import {
  createSessionToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from "./crypto.js";

interface AccountRow {
  id: string;
  email: string;
  password_hash: string;
  created_at: Date;
  is_admin: boolean;
  blocked_at: Date | null;
}

function toPublic(
  row: Pick<AccountRow, "id" | "email" | "created_at" | "is_admin">,
): AuthUserPublic {
  return {
    id: row.id,
    email: row.email,
    createdAt: row.created_at.toISOString(),
    isAdmin: Boolean(row.is_admin),
  };
}

export async function registerAccount(
  email: string,
  password: string,
): Promise<{ user: AuthUserPublic; sessionToken: string }> {
  const normalized = email.trim().toLowerCase();
  if (!normalized || !password || password.length < 8) {
    throw Object.assign(new Error("Invalid email or password (min 8 chars)"), {
      statusCode: 400,
    });
  }

  const passwordHash = await hashPassword(password);

  try {
    const { rows } = await query<AccountRow>(
      `INSERT INTO accounts (email, password_hash)
       VALUES ($1, $2)
       RETURNING id, email, password_hash, created_at, is_admin, blocked_at`,
      [normalized, passwordHash],
    );
    const account = rows[0];
    if (!account) {
      throw Object.assign(new Error("Failed to create account"), {
        statusCode: 500,
      });
    }

    await query(
      `INSERT INTO player_state (account_id) VALUES ($1)
       ON CONFLICT DO NOTHING`,
      [account.id],
    );

    // UserFaces is preinstalled for every new account
    await query(
      `INSERT INTO installed_apps (account_id, app_id, paid_price)
       VALUES ($1, 'userfaces', 0)
       ON CONFLICT DO NOTHING`,
      [account.id],
    );

    const sessionToken = await createSession(account.id);
    return { user: toPublic(account), sessionToken };
  } catch (err: unknown) {
    const code =
      err && typeof err === "object" && "code" in err
        ? String((err as { code: string }).code)
        : "";
    if (code === "23505") {
      throw Object.assign(new Error("Email already registered"), {
        statusCode: 409,
      });
    }
    throw err;
  }
}

export async function loginAccount(
  email: string,
  password: string,
): Promise<{ user: AuthUserPublic; sessionToken: string }> {
  const normalized = email.trim().toLowerCase();
  const { rows } = await query<AccountRow>(
    `SELECT id, email, password_hash, created_at, is_admin, blocked_at
     FROM accounts WHERE email = $1`,
    [normalized],
  );
  const account = rows[0];
  if (!account) {
    throw Object.assign(new Error("Invalid email or password"), {
      statusCode: 401,
    });
  }

  const ok = await verifyPassword(password, account.password_hash);
  if (!ok) {
    throw Object.assign(new Error("Invalid email or password"), {
      statusCode: 401,
    });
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
    `SELECT a.id, a.email, a.password_hash, a.created_at, a.is_admin, a.blocked_at
     FROM sessions s
     JOIN accounts a ON a.id = s.account_id
     WHERE s.token_hash = $1 AND s.expires_at > now()`,
    [tokenHash],
  );
  const account = rows[0];
  if (!account) return null;
  if (account.blocked_at) {
    // Drop the stale session so a blocked account cannot keep playing.
    await query(`DELETE FROM sessions WHERE token_hash = $1`, [tokenHash]);
    return null;
  }
  return toPublic(account);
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

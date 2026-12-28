import {
  EMAIL_CONFIRMATION_LINK_SECONDS,
  GAMBERO_ACCOUNT_ID,
  GAMBERO_EMAIL,
  PASSWORD_RESET_LINK_SECONDS,
} from "@h4ck/shared";
import type { PoolClient } from "pg";
import { pool } from "../db/pool.js";
import { closeAccountSockets } from "../realtime/hub.js";
import {
  deliverAccountEmail,
  emailConfirmationBlocksAccess,
  emailError,
  requireAccountEmailSettings,
  type AccountEmailPurpose,
  type AccountEmailSettings,
} from "./accountEmailDelivery.js";
import { createSessionToken, hashPassword, hashToken } from "./crypto.js";

const INVALID_LINK_MESSAGE =
  "This link is invalid or has expired. Request a new email.";

interface EmailAccount {
  id: string;
  email: string | null;
  is_npc: boolean;
  is_bot: boolean;
  blocked_at: Date | null;
  anonymized_at: Date | null;
  email_confirmation_state: string;
}

const ACCOUNT_FIELDS =
  "id, email, is_npc, is_bot, blocked_at, anonymized_at, email_confirmation_state";

function canReceiveAccountEmail(
  account: EmailAccount,
): account is EmailAccount & {
  email: string;
} {
  return Boolean(
    account.email &&
    !account.is_npc &&
    !account.is_bot &&
    !account.blocked_at &&
    !account.anonymized_at &&
    account.id !== GAMBERO_ACCOUNT_ID &&
    account.email.trim().toLowerCase() !== GAMBERO_EMAIL,
  );
}

async function transaction<T>(
  action: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await action(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

function messageFor(
  purpose: AccountEmailPurpose,
  link: string,
): { subject: string; text: string } {
  if (purpose === "email_confirmation") {
    return {
      subject: "Confirm your Future Hackers email",
      text:
        "Open this link to confirm your email address for Future Hackers:\n\n" +
        `${link}\n\n` +
        `This link can be used once and expires ${EMAIL_CONFIRMATION_LINK_SECONDS / 3600} hours after it was sent.\n\n` +
        "If you did not create this account, ignore this email.",
    };
  }
  return {
    subject: "Reset your Future Hackers password",
    text:
      "Open this link to choose a new password for Future Hackers:\n\n" +
      `${link}\n\n` +
      `This link can be used once and expires ${PASSWORD_RESET_LINK_SECONDS / 3600} hour after it was sent.\n\n` +
      "If you did not request a password reset, ignore this email.",
  };
}

export async function sendAccountEmail(
  email: string,
  purpose: AccountEmailPurpose,
  settings: AccountEmailSettings = requireAccountEmailSettings(),
): Promise<void> {
  const normalized = email.trim().toLowerCase();
  const token = createSessionToken();
  const tokenHash = hashToken(token);
  const seconds =
    purpose === "email_confirmation"
      ? settings.confirmationSeconds
      : settings.passwordResetSeconds;

  const recipient = await transaction(async (client) => {
    const { rows } = await client.query<EmailAccount>(
      `SELECT ${ACCOUNT_FIELDS} FROM accounts WHERE email = $1 FOR UPDATE`,
      [normalized],
    );
    const account = rows[0];
    if (!account || !canReceiveAccountEmail(account)) return null;
    if (
      purpose === "email_confirmation" &&
      !emailConfirmationBlocksAccess(account.email_confirmation_state)
    ) {
      return null;
    }
    await client.query(
      `DELETE FROM account_email_tokens
       WHERE account_id = $1 AND expires_at <= now()`,
      [account.id],
    );
    await client.query(
      `INSERT INTO account_email_tokens (token_hash, account_id, purpose, email, expires_at)
       VALUES ($1, $2, $3, $4, now() + ($5::double precision * interval '1 second'))`,
      [tokenHash, account.id, purpose, account.email, seconds],
    );
    return account.email;
  });

  if (!recipient) return;

  // Fragments are not sent to web servers or included in referrer headers.
  const action =
    purpose === "email_confirmation" ? "confirm-email" : "reset-password";
  const link = `${settings.publicUrl}/#${action}=${encodeURIComponent(token)}`;
  try {
    await deliverAccountEmail(settings, {
      to: recipient,
      purpose,
      ...messageFor(purpose, link),
    });
  } catch (err) {
    await pool.query(`DELETE FROM account_email_tokens WHERE token_hash = $1`, [
      tokenHash,
    ]);
    throw err;
  }
}

const pendingDeliveries = new Set<Promise<void>>();

/** Run independently of the response so timing does not reveal registered emails. */
export function queueAccountEmail(
  email: string,
  purpose: AccountEmailPurpose,
  settings: AccountEmailSettings,
): void {
  const delivery = sendAccountEmail(email, purpose, settings)
    .catch(() => {
      console.error("Account email delivery failed.");
    })
    .finally(() => {
      pendingDeliveries.delete(delivery);
    });
  pendingDeliveries.add(delivery);
}

export async function waitForAccountEmails(): Promise<void> {
  while (pendingDeliveries.size > 0) {
    await Promise.all([...pendingDeliveries]);
  }
}

async function lockTokenAccount(
  client: PoolClient,
  token: string,
  purpose: AccountEmailPurpose,
): Promise<{ account: EmailAccount & { email: string }; tokenHash: string }> {
  const tokenHash = hashToken(token);
  const found = await client.query<{ account_id: string }>(
    `SELECT account_id FROM account_email_tokens
     WHERE token_hash = $1 AND purpose = $2`,
    [tokenHash, purpose],
  );
  const accountId = found.rows[0]?.account_id;
  if (!accountId) throw emailError(INVALID_LINK_MESSAGE, 400);

  // All account email operations lock the account first, as account closure does.
  const { rows } = await client.query<EmailAccount>(
    `SELECT ${ACCOUNT_FIELDS} FROM accounts WHERE id = $1 FOR UPDATE`,
    [accountId],
  );
  const account = rows[0];
  if (!account || !canReceiveAccountEmail(account)) {
    throw emailError(INVALID_LINK_MESSAGE, 400);
  }
  const consumed = await client.query(
    `DELETE FROM account_email_tokens
     WHERE token_hash = $1 AND account_id = $2 AND purpose = $3
       AND email = $4 AND expires_at > clock_timestamp()
     RETURNING token_hash`,
    [tokenHash, account.id, purpose, account.email],
  );
  if (!consumed.rowCount) throw emailError(INVALID_LINK_MESSAGE, 400);
  return { account, tokenHash };
}

export async function confirmAccountEmail(token: string): Promise<void> {
  await transaction(async (client) => {
    const { account } = await lockTokenAccount(
      client,
      token,
      "email_confirmation",
    );
    await client.query(
      `UPDATE accounts
       SET email_confirmation_state = 'confirmed',
           email_confirmed_at = now(),
           updated_at = now()
       WHERE id = $1`,
      [account.id],
    );
    await client.query(
      `DELETE FROM account_email_tokens
       WHERE account_id = $1 AND purpose = 'email_confirmation'`,
      [account.id],
    );
  });
}

export async function resetAccountPassword(
  token: string,
  password: string,
): Promise<string> {
  if (password.length < 8 || password.length > 128) {
    throw emailError("Password must be 8 to 128 characters.", 400);
  }
  const passwordHash = await hashPassword(password);
  const result = await transaction(async (client) => {
    const { account } = await lockTokenAccount(client, token, "password_reset");
    await client.query(
      `UPDATE accounts SET password_hash = $2, updated_at = now()
       WHERE id = $1`,
      [account.id, passwordHash],
    );
    await client.query(`DELETE FROM sessions WHERE account_id = $1`, [
      account.id,
    ]);
    await client.query(
      `DELETE FROM account_email_tokens
       WHERE account_id = $1 AND purpose = 'password_reset'`,
      [account.id],
    );
    return account;
  });
  closeAccountSockets(result.id, "password changed");
  return result.email;
}

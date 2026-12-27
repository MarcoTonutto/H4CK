import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import "../config.js";

export type AccountEmailPurpose = "email_confirmation" | "password_reset";

export interface AccountEmail {
  to: string;
  subject: string;
  text: string;
  purpose: AccountEmailPurpose;
}

export interface AccountEmailSettings {
  publicUrl: string;
  confirmationSeconds: number;
  passwordResetSeconds: number;
  existingAccounts: "allow" | "require_confirmation";
  localDirectory: string;
}

export const EMAIL_UNAVAILABLE_MESSAGE =
  "Email service is currently unavailable. Try again later.";

export function emailError(
  message: string,
  statusCode: number,
  code?: string,
): Error {
  return Object.assign(new Error(message), { statusCode, code });
}

function positiveSeconds(value: string | undefined): number | null {
  if (!value || !/^\d+$/.test(value.trim())) return null;
  const seconds = Number(value.trim());
  // Upper bound keeps date calculations valid; it is not a link lifetime.
  if (
    !Number.isSafeInteger(seconds) ||
    seconds <= 0 ||
    seconds > 2_147_483_647
  ) {
    return null;
  }
  return seconds;
}

export function existingAccountEmailPolicy():
  "allow" | "require_confirmation" | null {
  const value = process.env.AUTH_EXISTING_ACCOUNTS;
  if (value === "allow" || value === "require_confirmation") return value;
  return null;
}

export function emailConfirmationBlocksAccess(state: string): boolean {
  if (state === "pending") return true;
  if (state === "legacy") {
    return existingAccountEmailPolicy() === "require_confirmation";
  }
  return false;
}

export function localEmailDirectory(): string {
  return (
    process.env.AUTH_EMAIL_LOCAL_DIRECTORY ||
    join(tmpdir(), "h4ck-account-email")
  );
}

/**
 * Link lifetimes and the treatment of existing accounts have no defaults:
 * they are product decisions that have not been made yet.
 */
export function getAccountEmailSettings(): AccountEmailSettings | null {
  const production = process.env.NODE_ENV === "production";
  if (process.env.AUTH_EMAIL_TRANSPORT !== "local" || production) {
    return null;
  }
  const confirmationSeconds = positiveSeconds(
    process.env.AUTH_EMAIL_CONFIRMATION_SECONDS,
  );
  const passwordResetSeconds = positiveSeconds(
    process.env.AUTH_PASSWORD_RESET_SECONDS,
  );
  const existingAccounts = existingAccountEmailPolicy();
  if (!confirmationSeconds || !passwordResetSeconds || !existingAccounts) {
    return null;
  }
  const rawUrl = process.env.AUTH_PUBLIC_URL || "http://localhost:5173";
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return {
      publicUrl: url.origin,
      confirmationSeconds,
      passwordResetSeconds,
      existingAccounts,
      localDirectory: localEmailDirectory(),
    };
  } catch {
    return null;
  }
}

export function requireAccountEmailSettings(): AccountEmailSettings {
  const settings = getAccountEmailSettings();
  if (!settings) {
    throw emailError(EMAIL_UNAVAILABLE_MESSAGE, 503);
  }
  return settings;
}

/** Local test delivery. A production sender must be connected here before release. */
export async function deliverAccountEmail(
  settings: AccountEmailSettings,
  email: AccountEmail,
): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw emailError(EMAIL_UNAVAILABLE_MESSAGE, 503);
  }
  await mkdir(settings.localDirectory, { recursive: true, mode: 0o700 });
  const id = `${Date.now()}-${randomUUID()}`;
  await writeFile(
    join(settings.localDirectory, `${id}.json`),
    JSON.stringify({ ...email, createdAt: new Date().toISOString() }, null, 2),
    { mode: 0o600 },
  );
}

import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  EMAIL_CONFIRMATION_LINK_SECONDS,
  PASSWORD_RESET_LINK_SECONDS,
} from "@h4ck/shared";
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

export function emailConfirmationBlocksAccess(state: string): boolean {
  // Accounts created before email confirmation keep their existing access.
  return state === "pending";
}

export function localEmailDirectory(): string {
  return (
    process.env.AUTH_EMAIL_LOCAL_DIRECTORY ||
    join(tmpdir(), "h4ck-account-email")
  );
}

export function getAccountEmailSettings(): AccountEmailSettings | null {
  const production = process.env.NODE_ENV === "production";
  if (process.env.AUTH_EMAIL_TRANSPORT !== "local" || production) {
    return null;
  }
  const rawUrl = process.env.AUTH_PUBLIC_URL || "http://localhost:5173";
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return {
      publicUrl: url.origin,
      confirmationSeconds: EMAIL_CONFIRMATION_LINK_SECONDS,
      passwordResetSeconds: PASSWORD_RESET_LINK_SECONDS,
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

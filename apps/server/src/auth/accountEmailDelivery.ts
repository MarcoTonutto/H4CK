import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  EMAIL_CONFIRMATION_LINK_SECONDS,
  PASSWORD_RESET_LINK_SECONDS,
} from "@h4ck/shared";
import "../config.js";
import { sendSmtpEmail, type SmtpSettings } from "./accountEmailSmtp.js";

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
  transport: "local" | "smtp";
  localDirectory: string;
  from: string;
  smtp: SmtpSettings | null;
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

function publicUrlFromEnv(fallback?: string): string | null {
  const rawUrl = process.env.AUTH_PUBLIC_URL || fallback;
  if (!rawUrl) return null;
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

function smtpSettingsFromEnv(): SmtpSettings | null {
  const host = process.env.AUTH_SMTP_HOST?.trim();
  const user = process.env.AUTH_SMTP_USER?.trim();
  const password = process.env.AUTH_SMTP_PASSWORD?.trim();
  const from = process.env.AUTH_EMAIL_FROM?.trim();
  const port = Number(process.env.AUTH_SMTP_PORT || "587");
  if (!host || !user || !password || !from) return null;
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
  return {
    host,
    port,
    user,
    password,
    from,
    tlsInsecure: process.env.AUTH_SMTP_TLS_INSECURE === "1",
  };
}

export function getAccountEmailSettings(): AccountEmailSettings | null {
  const production = process.env.NODE_ENV === "production";
  const transport = process.env.AUTH_EMAIL_TRANSPORT;
  const publicUrl = publicUrlFromEnv(
    transport === "local" && !production ? "http://localhost:5173" : undefined,
  );
  if (!publicUrl) return null;

  if (transport === "local") {
    if (production) return null;
    return {
      publicUrl,
      confirmationSeconds: EMAIL_CONFIRMATION_LINK_SECONDS,
      passwordResetSeconds: PASSWORD_RESET_LINK_SECONDS,
      transport: "local",
      localDirectory: localEmailDirectory(),
      from:
        process.env.AUTH_EMAIL_FROM?.trim() ||
        "Future Hackers <noreply@localhost>",
      smtp: null,
    };
  }

  if (transport === "smtp") {
    const smtp = smtpSettingsFromEnv();
    if (!smtp) return null;
    if (production && publicUrl.startsWith("http:")) return null;
    return {
      publicUrl,
      confirmationSeconds: EMAIL_CONFIRMATION_LINK_SECONDS,
      passwordResetSeconds: PASSWORD_RESET_LINK_SECONDS,
      transport: "smtp",
      localDirectory: localEmailDirectory(),
      from: smtp.from,
      smtp,
    };
  }

  return null;
}

export function requireAccountEmailSettings(): AccountEmailSettings {
  const settings = getAccountEmailSettings();
  if (!settings) {
    throw emailError(EMAIL_UNAVAILABLE_MESSAGE, 503);
  }
  return settings;
}

/** Local files in development, SMTP when AUTH_EMAIL_TRANSPORT=smtp. */
export async function deliverAccountEmail(
  settings: AccountEmailSettings,
  email: AccountEmail,
): Promise<void> {
  if (settings.transport === "smtp") {
    if (!settings.smtp) {
      throw emailError(EMAIL_UNAVAILABLE_MESSAGE, 503);
    }
    try {
      await sendSmtpEmail(settings.smtp, email);
    } catch {
      throw emailError(EMAIL_UNAVAILABLE_MESSAGE, 503);
    }
    return;
  }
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

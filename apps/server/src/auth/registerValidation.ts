import { z } from "zod";
import {
  USERFACES_BIO_MAX,
  USERFACES_NICK_MAX,
  USERFACES_NICK_MIN,
  USERFACES_NICK_PATTERN,
} from "@h4ck/shared";
/** Same opaque copy as auth/service AUTH_GENERIC_ERROR (avoid importing the service graph in unit tests). */
const AUTH_GENERIC_ERROR = "Invalid email or password";

const NICK_RULE_MESSAGE = `Nick must be ${USERFACES_NICK_MIN} to ${USERFACES_NICK_MAX} chars: letters, numbers, underscore`;

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
});

export const registerBodySchema = credentialsSchema.extend({
  inviteCode: z.string().max(256).optional(),
  acceptLegal: z.boolean().optional(),
  nick: z
    .string()
    .min(USERFACES_NICK_MIN)
    .max(USERFACES_NICK_MAX)
    .regex(USERFACES_NICK_PATTERN, NICK_RULE_MESSAGE),
  bio: z.string().max(USERFACES_BIO_MAX).optional(),
  avatarId: z.string().max(64).nullable().optional(),
});

export type RegisterBody = z.infer<typeof registerBodySchema>;

/**
 * Trim pasted whitespace before schema checks.
 * Trailing spaces on email used to fail zod.email and surface as
 * AUTH_GENERIC_ERROR ("Invalid email or password").
 */
export function preprocessRegisterBody(body: unknown): unknown {
  if (!body || typeof body !== "object") return body;
  const raw = body as Record<string, unknown>;
  const next: Record<string, unknown> = { ...raw };
  if (typeof next.email === "string") next.email = next.email.trim();
  if (typeof next.nick === "string") next.nick = next.nick.trim();
  if (typeof next.inviteCode === "string") {
    const trimmed = next.inviteCode.trim();
    next.inviteCode = trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof next.bio === "string") next.bio = next.bio.trim();
  return next;
}

export function registerValidationError(
  parsed: z.SafeParseError<unknown>,
): string {
  const issue = parsed.error.issues[0];
  const path = issue?.path[0];
  if (path === "nick") {
    // Zod uses "Required" / min length copy; always show the UserFaces rule.
    return NICK_RULE_MESSAGE;
  }
  if (path === "email") {
    return "Enter a valid email address.";
  }
  if (path === "password") {
    return "Password must be 8 to 128 characters.";
  }
  if (path === "bio") {
    return `Bio max ${USERFACES_BIO_MAX} characters`;
  }
  if (path === "avatarId") {
    return "Unknown avatar";
  }
  return AUTH_GENERIC_ERROR;
}

export function parseRegisterBody(body: unknown):
  | { ok: true; data: RegisterBody }
  | { ok: false; error: string } {
  const parsed = registerBodySchema.safeParse(preprocessRegisterBody(body));
  if (!parsed.success) {
    return { ok: false, error: registerValidationError(parsed) };
  }
  return { ok: true, data: parsed.data };
}

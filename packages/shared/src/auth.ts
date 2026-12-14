/**
 * Authentication request/response types for the public API.
 */

export interface AuthUserPublic {
  id: string;
  email: string;
  createdAt: string;
  /** True only when the account has the admin role (command line grant). */
  isAdmin: boolean;
  /**
   * True until the player dismisses the first-run alpha note.
   * Omitted by older callers that only need identity.
   */
  showAlphaWelcome?: boolean;
  /**
   * True until first-run OS setup finished (account + UserFaces in one step).
   * Existing accounts are stamped by migration so they never see setup again.
   */
  needsOsFirstInstall?: boolean;
}

/** How new accounts are accepted. Existing accounts always keep logging in. */
export const REGISTRATION_MODES = ["invite", "open"] as const;
export type RegistrationMode = (typeof REGISTRATION_MODES)[number];

/**
 * CHOICE: 24 random bytes as base64url (32 characters). Long enough that
 * guessing is not practical; short enough to paste on a phone.
 */
export const INVITE_CODE_RANDOM_BYTES = 24;

/** CHOICE: prefix stored for Admin lists. Full code shown only at creation. */
export const INVITE_CODE_PREFIX_LENGTH = 8;

/** CHOICE: failed invite checks per address in the window, then HTTP 429. */
export const INVITE_FAIL_LIMIT_PER_IP = 8;

/** CHOICE: 15 minute window for failed invite checks per address. */
export const INVITE_FAIL_WINDOW_MS = 15 * 60 * 1000;

/** Same message for missing, unknown, used, or revoked codes. */
export const INVALID_INVITE_CODE_MESSAGE = "Invalid invite code";

export const INVITE_RATE_LIMIT_MESSAGE =
  "Too many invite attempts. Try again later.";

export interface RegisterRequest {
  email: string;
  password: string;
  /** Required when registration mode is invite; ignored when open. */
  inviteCode?: string;
  /** Must be true. The server stores the time and the text versions. */
  acceptLegal: boolean;
  /**
   * UserFaces nick created in the same transaction as the account
   * (first-run OS setup). Required on the public register route.
   */
  nick: string;
  /** Optional UserFaces bio (same rules as profile edit). */
  bio?: string;
  /** Free gallery avatar id, or omit for nick-hash fallback. */
  avatarId?: string | null;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface AuthResponse {
  user: AuthUserPublic;
}

export interface MeResponse {
  user: AuthUserPublic | null;
}

export interface RegistrationModeResponse {
  registrationMode: RegistrationMode;
}

export function isRegistrationMode(value: string): value is RegistrationMode {
  return (REGISTRATION_MODES as readonly string[]).includes(value);
}

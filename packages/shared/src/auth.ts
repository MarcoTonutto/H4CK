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
   * True until the player finishes UserFaces public-name setup after register.
   * CHOICE: accounts may exist without a userfaces_profiles row; the game shell
   * stays gated until a profile exists. Existing players already have a profile.
   */
  needsUserFacesProfile?: boolean;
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
  /** Only used when registration mode is invite; ignored when open. */
  inviteCode?: string;
  /** Must be true. The server stores the time and the text versions. */
  acceptLegal: boolean;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface AuthResponse {
  user: AuthUserPublic;
}

/** Password reset links are valid for 1 hour. */
export const PASSWORD_RESET_LINK_SECONDS = 60 * 60;
/** Email confirmation links are valid for 24 hours. */
export const EMAIL_CONFIRMATION_LINK_SECONDS = 24 * 60 * 60;

export interface RegisterResponse {
  confirmationRequired: true;
  message: string;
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

/**
 * Authentication request/response types for the public API.
 */

export interface AuthUserPublic {
  id: string;
  email: string;
  createdAt: string;
  /** True only when the account has the admin role (CLI grant). */
  isAdmin: boolean;
}

export interface RegisterRequest {
  email: string;
  password: string;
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

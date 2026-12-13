import "dotenv/config";
import {
  isRegistrationMode,
  type RegistrationMode,
} from "@h4ck/shared";
import { filterPublicCorsOrigins } from "./auth/origin.js";

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

/**
 * DEV cheats (MoneyBank click grant). Hard-off when NODE_ENV=production,
 * even if DEV_CHEATS=1 is set. Otherwise on for NODE_ENV=development
 * (default) or explicit DEV_CHEATS=1.
 */
export function computeDevCheatsEnabled(env: {
  NODE_ENV?: string;
  DEV_CHEATS?: string;
}): boolean {
  if (env.NODE_ENV === "production") return false;
  if (env.DEV_CHEATS === "1") return true;
  return (env.NODE_ENV ?? "development") === "development";
}

/**
 * CHOICE: production defaults to invite so a missing env var cannot reopen
 * signups. Non-production defaults to open so local smoke tests keep working.
 * An explicit REGISTRATION_MODE always wins. Unknown values throw.
 */
export function computeRegistrationMode(env: {
  NODE_ENV?: string;
  REGISTRATION_MODE?: string;
}): RegistrationMode {
  const raw = (env.REGISTRATION_MODE ?? "").trim().toLowerCase();
  if (raw.length > 0) {
    if (!isRegistrationMode(raw)) {
      throw new Error(
        `Invalid REGISTRATION_MODE="${env.REGISTRATION_MODE}" (use invite or open)`,
      );
    }
    return raw;
  }
  return env.NODE_ENV === "production" ? "invite" : "open";
}

export const config = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  port: Number(process.env.PORT ?? 3001),
  databaseUrl: required(
    "DATABASE_URL",
    "postgres://h4ck:h4ck@localhost:5432/h4ck",
  ),
  redisUrl: required("REDIS_URL", "redis://localhost:6379"),
  sessionSecret: required(
    "SESSION_SECRET",
    "dev-only-session-secret-change-me",
  ),
  corsOrigins: filterPublicCorsOrigins(
    (
      process.env.CORS_ORIGIN ??
      "http://localhost:5173,http://localhost,https://localhost,capacitor://localhost"
    )
      .split(",")
      .map((value) => value.trim())
      .filter((value) => value.length > 0),
    process.env.NODE_ENV ?? "development",
    process.env.ALLOW_NATIVE_APP_ORIGINS === "1",
  ),
  sessionCookieSameSite:
    (process.env.SESSION_COOKIE_SAME_SITE as "lax" | "strict" | "none") ??
    "lax",
  sessionCookieSecure:
    process.env.SESSION_COOKIE_SECURE == null
      ? process.env.NODE_ENV === "production"
      : process.env.SESSION_COOKIE_SECURE === "1",
  /** Trust X-Forwarded-* when behind a reverse proxy (Caddy, etc.) */
  trustProxy:
    process.env.TRUST_PROXY == null
      ? process.env.NODE_ENV === "production"
      : process.env.TRUST_PROXY === "1",
  /** Session cookie max age (7 days) */
  sessionTtlSeconds: 60 * 60 * 24 * 7,
  /** Explicit money grant helpers — never true in production builds */
  get devCheats(): boolean {
    return computeDevCheatsEnabled(process.env);
  },
  get registrationMode(): RegistrationMode {
    return computeRegistrationMode(process.env);
  },
};

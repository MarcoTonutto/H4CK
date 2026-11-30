import "dotenv/config";

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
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
  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:5173",
  /** Session cookie max age (7 days) */
  sessionTtlSeconds: 60 * 60 * 24 * 7,
};

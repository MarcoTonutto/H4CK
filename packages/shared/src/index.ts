/** Shared types for Future Hackers / H4CK alpha */

export interface GlobalClock {
  /** ISO-8601 UTC timestamp from the authoritative server clock */
  nowUtc: string;
  /** Unix epoch milliseconds (UTC) */
  epochMs: number;
  /** Calendar date in UTC (YYYY-MM-DD) — game day boundary uses 00:00 UTC */
  gameDayUtc: string;
  /** Midnight of the current game day (00:00 UTC) as ISO string */
  midnightUtc: string;
}

export interface AuthUserPublic {
  id: string;
  email: string;
  createdAt: string;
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

/** Stub app ids shown on the OS home screen (MVP core + preinstalled) */
export const STUB_APP_IDS = [
  "userfaces",
  "store",
  "moneybank",
  "workworkwork",
  "h4ck",
  "serverhub",
] as const;

export type StubAppId = (typeof STUB_APP_IDS)[number];

export const STUB_APPS: Record<
  StubAppId,
  { name: string; label: string; preinstalled: boolean }
> = {
  userfaces: { name: "UserFaces", label: "Social", preinstalled: true },
  store: { name: "Store", label: "Apps", preinstalled: true },
  moneybank: { name: "MoneyBank", label: "Bank", preinstalled: false },
  workworkwork: { name: "WorkWorkWork", label: "Jobs", preinstalled: false },
  h4ck: { name: "H4CK", label: "Tools", preinstalled: false },
  serverhub: { name: "ServerHub", label: "Servers", preinstalled: false },
};

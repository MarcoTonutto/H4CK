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

/** WorkWorkWork job catalog (alpha numbers — playtest later) */
export const JOB_IDS = [
  "software_engineer",
  "crypto_lover",
  "influencer",
  "network_technician",
  "accountant",
] as const;

export type JobId = (typeof JOB_IDS)[number];

export interface JobDefinition {
  id: JobId;
  name: string;
  /** Full daily salary in in-game money */
  dailySalary: number;
  /** Short EN perk blurb shown on the job board */
  perk: string;
  /** True when the perk is not active in this alpha slice */
  perkDeferred: boolean;
}

export const JOBS: Record<JobId, JobDefinition> = {
  software_engineer: {
    id: "software_engineer",
    name: "Software Engineer",
    dailySalary: 100,
    perk: "−3% hacking times",
    perkDeferred: false,
  },
  crypto_lover: {
    id: "crypto_lover",
    name: "Crypto Lover",
    dailySalary: 200,
    perk: "Investment fee discount (post-MVP)",
    perkDeferred: true,
  },
  influencer: {
    id: "influencer",
    name: "Influencer",
    dailySalary: 60,
    perk: "Feed post chance (deferred until UserFaces feed)",
    perkDeferred: true,
  },
  network_technician: {
    id: "network_technician",
    name: "Network Technician",
    dailySalary: 100,
    perk: "+2% hacking success chance",
    perkDeferred: false,
  },
  accountant: {
    id: "accountant",
    name: "Accountant",
    dailySalary: 150,
    perk: "−3% in-game purchase prices",
    perkDeferred: false,
  },
};

export const JOB_LIST: JobDefinition[] = JOB_IDS.map((id) => JOBS[id]);

/** Partial salary rate when absent for a full game day (00:00 UTC boundary) */
export const SALARY_PARTIAL_RATE = 0.3;
/** Max consecutive absence partials that still pay */
export const SALARY_ABSENCE_CAP_DAYS = 30;

export type LedgerKind = "salary_full" | "salary_partial";

export interface LedgerEntry {
  id: string;
  amount: number;
  balanceAfter: number;
  kind: LedgerKind | string;
  memo: string;
  createdAt: string;
}

export interface EmploymentState {
  activeJobId: JobId | null;
  activeJob: JobDefinition | null;
  lastSalaryGameDay: string | null;
  lastLoginGameDay: string | null;
  salaryAbsenceDays: number;
  todaySalaryPaid: boolean;
}

export interface WorkStatusResponse {
  jobs: JobDefinition[];
  employment: EmploymentState;
  money: number;
  gameDayUtc: string;
  partialRate: number;
  absenceCapDays: number;
}

export interface TakeJobRequest {
  jobId: JobId;
}

export interface BankSummaryResponse {
  money: number;
  ledger: LedgerEntry[];
  gameDayUtc: string;
}

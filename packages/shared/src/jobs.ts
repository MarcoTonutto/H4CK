/**
 * WorkWorkWork job catalog, salary rules, and employment status types.
 */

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
    dailySalary: 420,
    perk: "−3% hacking times",
    perkDeferred: false,
  },
  crypto_lover: {
    id: "crypto_lover",
    name: "Crypto Lover",
    dailySalary: 500,
    perk: "Investment fee discount (post-MVP)",
    perkDeferred: true,
  },
  influencer: {
    id: "influencer",
    name: "Influencer",
    dailySalary: 330,
    perk: "Feed post chance (deferred until UserFaces feed)",
    perkDeferred: true,
  },
  network_technician: {
    id: "network_technician",
    name: "Network Technician",
    dailySalary: 470,
    perk: "+2% hacking success chance",
    perkDeferred: false,
  },
  accountant: {
    id: "accountant",
    name: "Accountant",
    dailySalary: 390,
    perk: "−3% in-game purchase prices",
    perkDeferred: false,
  },
};

export const JOB_LIST: JobDefinition[] = JOB_IDS.map((id) => JOBS[id]);

/** Partial salary rate when absent for a full game day (00:00 UTC boundary) */
export const SALARY_PARTIAL_RATE = 0.3;
/** Max consecutive absence partials that still pay */
export const SALARY_ABSENCE_CAP_DAYS = 30;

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
  /**
   * Player-company employment summary for WorkWorkWork chrome.
   * Full RO desk is `GET /api/work/employer`.
   */
  playerCompany: {
    role: "none" | "employee" | "owner";
    companyName: string | null;
    canLeave: boolean;
  };
}

export interface TakeJobRequest {
  jobId: JobId;
}

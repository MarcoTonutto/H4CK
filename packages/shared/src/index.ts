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

/** App ids on the OS home screen (MVP core + preinstalled + paid) */
export const OS_APP_IDS = [
  "userfaces",
  "store",
  "moneybank",
  "workworkwork",
  "h4ck",
  "serverhub",
  "bigblackmarket",
] as const;

export type OsAppId = (typeof OS_APP_IDS)[number];

/** @deprecated Prefer OsAppId — kept for existing shell imports */
export type StubAppId = OsAppId;
/** @deprecated Prefer OS_APP_IDS */
export const STUB_APP_IDS = OS_APP_IDS;

export const OS_APPS: Record<
  OsAppId,
  { name: string; label: string; preinstalled: boolean; system: boolean }
> = {
  userfaces: {
    name: "UserFaces",
    label: "Social",
    preinstalled: true,
    system: false,
  },
  store: { name: "Store", label: "Apps", preinstalled: true, system: true },
  moneybank: {
    name: "MoneyBank",
    label: "Bank",
    preinstalled: false,
    system: false,
  },
  workworkwork: {
    name: "WorkWorkWork",
    label: "Jobs",
    preinstalled: false,
    system: false,
  },
  h4ck: { name: "H4CK", label: "Tools", preinstalled: false, system: false },
  serverhub: {
    name: "ServerHub",
    label: "Servers",
    preinstalled: false,
    system: false,
  },
  bigblackmarket: {
    name: "BigBlackMarket",
    label: "Market",
    preinstalled: false,
    system: false,
  },
};

/** @deprecated Prefer OS_APPS */
export const STUB_APPS = OS_APPS;

/** Apps listed in the Store catalog (UserFaces is preinstalled; Store is system) */
export const STORE_CATALOG_IDS = [
  "moneybank",
  "workworkwork",
  "h4ck",
  "serverhub",
  "bigblackmarket",
] as const;

export type StoreCatalogId = (typeof STORE_CATALOG_IDS)[number];

export interface StoreListing {
  id: StoreCatalogId;
  name: string;
  blurb: string;
  /** Base price in in-game money (0 = free) */
  price: number;
  free: boolean;
}

export const BIG_BLACK_MARKET_PRICE = 100_000;

export const STORE_CATALOG: Record<StoreCatalogId, StoreListing> = {
  moneybank: {
    id: "moneybank",
    name: "MoneyBank",
    blurb: "Official balance and ledger. Your money lives here.",
    price: 0,
    free: true,
  },
  workworkwork: {
    id: "workworkwork",
    name: "WorkWorkWork",
    blurb: "Public jobs board. One job at a time. Daily salary.",
    price: 0,
    free: true,
  },
  h4ck: {
    id: "h4ck",
    name: "H4CK",
    blurb: "Steal data and run scams. Coming online soon.",
    price: 0,
    free: true,
  },
  serverhub: {
    id: "serverhub",
    name: "ServerHub",
    blurb: "First server, memory cap, and Backup snapshots.",
    price: 0,
    free: true,
  },
  bigblackmarket: {
    id: "bigblackmarket",
    name: "BigBlackMarket",
    blurb: "Player data marketplace. Late-game sink — expensive on purpose.",
    price: BIG_BLACK_MARKET_PRICE,
    free: false,
  },
};

export const STORE_CATALOG_LIST: StoreListing[] = STORE_CATALOG_IDS.map(
  (id) => STORE_CATALOG[id],
);

/** ServerHub economy constants (MVP — no upgrades past the first server) */
export const MEMORY_CAP_NO_SERVER = 100;
export const MEMORY_CAP_FIRST_SERVER = 1000;
export const FIRST_SERVER_COST = 1000;
export const BACKUP_COST = 10_000;
/** Easy-hack duration placeholder without a server (~8 hours) */
export const HACK_TIME_NO_SERVER_HOURS = 8;
/** Time divisor after first server (≈ ÷3) */
export const HACK_TIME_SERVER_DIVISOR = 3;
export const HACK_TIME_WITH_SERVER_HOURS =
  Math.round((HACK_TIME_NO_SERVER_HOURS / HACK_TIME_SERVER_DIVISOR) * 100) /
  100;

/** Accountant job: −3% on in-game purchases */
export const ACCOUNTANT_PURCHASE_DISCOUNT = 0.03;

export function purchasePrice(
  basePrice: number,
  accountantDiscount: boolean,
): number {
  if (!accountantDiscount || basePrice <= 0) return basePrice;
  return Math.floor(basePrice * (1 - ACCOUNTANT_PURCHASE_DISCOUNT));
}

export function isMemoryFull(used: number, cap: number): boolean {
  return used >= cap;
}

export function approxHackHours(hasServer: boolean): number {
  return hasServer ? HACK_TIME_WITH_SERVER_HOURS : HACK_TIME_NO_SERVER_HOURS;
}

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

export type LedgerKind =
  | "salary_full"
  | "salary_partial"
  | "store_install"
  | "server_purchase"
  | "backup";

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

export interface MemoryStatus {
  used: number;
  cap: number;
  full: boolean;
  /** Actions blocked when memory is full */
  blocks: {
    stealData: boolean;
    newBackup: boolean;
    buyData: boolean;
  };
}

export interface StoreAppStatus {
  listing: StoreListing;
  installed: boolean;
  /** Price after Accountant discount (if any) */
  priceNow: number;
}

export interface StoreStatusResponse {
  catalog: StoreAppStatus[];
  installedAppIds: OsAppId[];
  money: number;
  accountantDiscount: boolean;
  memory: MemoryStatus;
  gameDayUtc: string;
}

export interface InstallAppRequest {
  appId: StoreCatalogId;
}

export interface ServerHubStatusResponse {
  hasServer: boolean;
  money: number;
  memory: MemoryStatus;
  firstServerCost: number;
  firstServerCostNow: number;
  backupCost: number;
  backupCostNow: number;
  accountantDiscount: boolean;
  approxEasyHackHours: number;
  lastBackupAt: string | null;
  backupCount: number;
  gameDayUtc: string;
}

export interface MarketListingStub {
  id: string;
  sellerNick: string;
  dataQty: number;
  price: number;
  expiresAt: string;
}

export interface MarketStatusResponse {
  installed: boolean;
  listings: MarketListingStub[];
  money: number;
  memory: MemoryStatus;
  gameDayUtc: string;
  note: string;
}

export interface StealDataHookRequest {
  /** Placeholder target id — H4CK loop not fully wired yet */
  targetId?: string;
}

export interface BuyDataHookRequest {
  /** Placeholder listing id */
  listingId?: string;
  /** Optional qty for future NPC/BM buys */
  qty?: number;
}

/** UserFaces nick rules (alpha) */
export const USERFACES_NICK_MIN = 3;
export const USERFACES_NICK_MAX = 24;
export const USERFACES_NICK_PATTERN = /^[A-Za-z0-9_]+$/;
export const USERFACES_BIO_MAX = 160;
export const CHAT_MESSAGE_MAX = 500;
/** Soft client/server rate: one outbound chat message per second */
export const CHAT_SEND_MIN_INTERVAL_MS = 1000;

export const REPORT_REASONS = [
  "spam",
  "harassment",
  "scam",
  "other",
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

export interface UserFacesProfile {
  accountId: string;
  nick: string;
  bio: string;
  fame: number;
  createdAt: string;
  updatedAt: string;
}

export interface UserFacesMeResponse {
  profile: UserFacesProfile | null;
  mutedNicks: string[];
  blockedNicks: string[];
  /** Feed posts deferred until post-alpha */
  feedAvailable: false;
}

export interface UpsertProfileRequest {
  nick: string;
  bio?: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderNick: string;
  body: string;
  createdAt: string;
}

export interface ChatConversationSummary {
  id: string;
  peerNick: string;
  peerAccountId: string;
  lastMessage: ChatMessage | null;
  muted: boolean;
  blocked: boolean;
  updatedAt: string;
}

export interface ConversationsResponse {
  conversations: ChatConversationSummary[];
}

export interface OpenConversationRequest {
  nick: string;
}

export interface SendChatMessageRequest {
  body: string;
}

export interface MessagesResponse {
  messages: ChatMessage[];
}

export interface MuteBlockRequest {
  nick: string;
}

export interface ReportRequest {
  nick: string;
  reason: ReportReason;
  note?: string;
  messageId?: string;
}

export interface SearchProfilesResponse {
  results: Array<Pick<UserFacesProfile, "nick" | "bio" | "fame">>;
}

/** WebSocket client → server envelopes */
export type WsClientMessage =
  | { type: "ping" }
  | { type: "chat.send"; conversationId: string; body: string };

/** WebSocket server → client envelopes */
export type WsServerMessage =
  | { type: "pong"; nowUtc: string }
  | { type: "ready"; accountId: string }
  | { type: "error"; error: string }
  | { type: "chat.message"; message: ChatMessage }
  | { type: "chat.sent"; message: ChatMessage };

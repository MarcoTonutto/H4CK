/**
 * Gambero onboarding steps, daily job templates, and related API types.
 */

/** Gambero world NPC (UserFaces nick — same EN/IT) */
export const GAMBERO_NICK = "Gambero";
/**
 * Stable mailbox id for Gambero chat DM foreign keys (seeded by migration 007).
 * Marked `accounts.is_npc` (migration 079): not a player, not loggable.
 * Public UserFaces persona id is `npc-gambero` in profiles.ts.
 */
export const GAMBERO_ACCOUNT_ID = "a0000000-0000-4000-8000-000000000001";
/** Mailbox email: not a player login (refused by auth). */
export const GAMBERO_EMAIL = "gambero@system.h4ck.local";
/** UserFaces / world persona id (NPC_PERSONA_PROFILES). */
export const GAMBERO_NPC_PERSONA_ID = "npc-gambero";

/**
 * Early onboarding Steal/Scam target: DunaTheDog (security rating 1).
 * Steal duration is fixed at 10 seconds for this id (see security-bands).
 */
export const GAMBERO_STEAL_TARGET_ID = "npc-duna-the-dog";
export const GAMBERO_STEAL_TARGET_LABEL = "DunaTheDog";
export const GAMBERO_STEAL_TARGET_KIND = "npc" as const;
/** Seeded absolute security rating for {@link GAMBERO_STEAL_TARGET_ID} */
export const GAMBERO_STEAL_TARGET_SEC = 1;

/**
 * Hard company seed (security rating 100). Flavor in early Gambero copy and
 * optional daily.01 only — not an onboarding gate (Marco 2026-12-05).
 * `mission` remains a legacy step value for rows already mid-progress.
 */
export const GAMBERO_MISSION_TARGET_ID = "company-civicnet-domo";
export const GAMBERO_MISSION_TARGET_LABEL = "CivicNet Domo";
export const GAMBERO_MISSION_TARGET_KIND = "company" as const;

/**
 * Work → ServerHub (+ first node) → H4CK → Steal → BigBlackMarket → Scam →
 * backup → police → final_mission (sample daily) → done.
 * `mission` is legacy only (auto-skipped; was CivicNet Domo).
 */
export const GAMBERO_ONBOARDING_STEPS = [
  "work",
  "server",
  "hack_app",
  "steal",
  "market",
  "scam",
  "mission",
  "backup",
  "police",
  "final_mission",
  "done",
] as const;

/** One-time reward for the tutorial's last sample-daily mission (Marco 2026-12-06). */
export const GAMBERO_FINAL_MISSION_REWARD = 5_000;

export type GamberoOnboardingStep = (typeof GAMBERO_ONBOARDING_STEPS)[number];

/** Message keys from docs/gambero-copy.md (EN day-1) */
export const GAMBERO_MESSAGE_KEYS = [
  "onb.work.01",
  "onb.work.02",
  "onb.hack_app.01",
  "onb.hack_app.02",
  "onb.steal.01",
  "onb.steal.02",
  "onb.market.01",
  "onb.market.02",
  "onb.scam.01",
  "onb.scam.02",
  "onb.mission.01",
  "onb.mission.02",
  "onb.server.01",
  "onb.server.02",
  "onb.backup.01",
  "onb.backup.02",
  "onb.police.01",
  "onb.police.02",
  "onb.final.01",
  "onb.final.02",
] as const;

export type GamberoMessageKey = (typeof GAMBERO_MESSAGE_KEYS)[number];

export interface GamberoOnboardingStatus {
  step: GamberoOnboardingStep;
  messagesSent: GamberoMessageKey[];
  missionTargetId: string | null;
  startedAt: string;
  updatedAt: string;
  completedAt: string | null;
}

/** Post-onboarding daily job objectives (NPC-only; no peer matching). */
export const GAMBERO_DAILY_OBJECTIVES = ["steal", "steal_then_scam"] as const;
export type GamberoDailyObjective = (typeof GAMBERO_DAILY_OBJECTIVES)[number];

export interface GamberoDailyTemplate {
  id: string;
  targetId: string;
  targetLabel: string;
  objective: GamberoDailyObjective;
  rewardMoney: number;
  /** Short EN brief (chat flavor; envelope uses objective + target) */
  brief: string;
}

/**
 * Rotating NPC daily jobs from docs/gambero-copy.md.
 * Fame rewards intentionally omitted (fame on hold).
 * daily.04 uses the Hillcroft NPC fallback — no peer 80–120% matching.
 */
export const GAMBERO_DAILY_TEMPLATES: readonly GamberoDailyTemplate[] = [
  {
    id: "daily.01",
    targetId: "company-civicnet-domo",
    targetLabel: "CivicNet Domo",
    objective: "steal",
    rewardMoney: 400,
    brief:
      "Domo's civic portals leave the cookies on the counter. Nibble the data before lunch.",
  },
  {
    id: "daily.02",
    targetId: "company-heliora-ethica",
    targetLabel: "Heliora Ethica Labs",
    objective: "steal_then_scam",
    rewardMoney: 600,
    brief:
      "Amaran's polite labs keep polite books. Be impolite. Steal, then Scam the same desk.",
  },
  {
    id: "daily.03",
    targetId: "company-coralreach",
    targetLabel: "Coralreach Fisheries",
    objective: "steal",
    rewardMoney: 350,
    brief:
      "Island fisheries, walls made of hope and wet rope. Scoop the data; don't drown in Interception.",
  },
  {
    id: "daily.04",
    targetId: "company-hillcroft-foods",
    targetLabel: "Hillcroft Niche Foods",
    objective: "steal",
    rewardMoney: 500,
    brief:
      "A soft desk roughly your height in the data pool. Borrow their data. They won't like you. I might.",
  },
  {
    id: "daily.05",
    targetId: "company-frontier-korr",
    targetLabel: "Frontier Korr Security",
    objective: "steal",
    rewardMoney: 550,
    brief:
      "Border contractor, loud boots, soft firewall. Steal first. Scam if their wallet looks lonely.",
  },
] as const;

export function gamberoDailyObjectiveLabel(
  objective: GamberoDailyObjective,
): string {
  if (objective === "steal_then_scam") return "Steal data, then Scam";
  return "Steal data";
}

export interface GamberoDailyJobView {
  id: string;
  gameDay: string;
  templateId: string;
  targetId: string;
  targetLabel: string;
  objective: GamberoDailyObjective;
  objectiveLabel: string;
  rewardMoney: number;
  status: "offered" | "completed";
  stealDone: boolean;
  scamDone: boolean;
  offeredAt: string;
  completedAt: string | null;
}

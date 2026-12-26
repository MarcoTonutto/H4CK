/** Shared row shapes and view mappers for H4CK hack jobs and player lock state. */
import type {
  DisinfoDirection,
  HackJobView,
  HackType,
  TargetKind,
  VirusHackMods,
} from "@h4ck/shared";
import type { PoliceRaidResult } from "../economy/police.js";

export interface PlayerHackRow {
  money: string;
  memory_cap: number;
  memory_used: number;
  has_server: boolean;
  memory_level: number;
  power_level: number;
  speed_level: number;
  security_level: number;
  loot_level: number;
  tracking: number;
  tracking_updated_at: Date;
  active_job_id: string | null;
  parallel_threads_level: number;
  dead_drop_quiet_keys_level?: number;
  dead_drop_bot_blanket_level?: number;
  dead_drop_quick_cool_level?: number;
  dead_drop_soft_restart_level?: number;
  police_lock_until: Date | null;
  created_at: Date;
}

export interface WorldTargetRow {
  id: string;
  kind: "npc" | "company" | "state";
  label: string;
  difficulty: number;
  data_stock: number;
  money: string;
  security: number;
}

export interface HackJobRow {
  id: string;
  attacker_id: string;
  hack_type: HackType;
  target_kind: TargetKind;
  target_id: string;
  target_label: string;
  status: HackJobView["status"];
  packet_id: string | null;
  started_at: Date;
  ends_at: Date;
  completed_at: Date | null;
  success_chance: number;
  result_json: Record<string, unknown> | null;
  mission_id: string | null;
  agent_id: string | null;
  helper_id?: string | null;
  heat_scale: number;
  money_cost?: number;
  reserved_packet_qty?: number;
  disinfo_sector_id: string | null;
  disinfo_direction: DisinfoDirection | null;
}

export function jobToView(row: HackJobRow): HackJobView {
  return {
    id: row.id,
    hackType: row.hack_type,
    targetKind: row.target_kind,
    targetId: row.target_id,
    targetLabel: row.target_label,
    status: row.status,
    startedAt: row.started_at.toISOString(),
    endsAt: row.ends_at.toISOString(),
    completedAt: row.completed_at ? row.completed_at.toISOString() : null,
    successChance: row.success_chance,
    result: row.result_json,
    missionId: row.mission_id,
    agentId: row.agent_id,
    helperId: row.helper_id ?? null,
    heatScale: row.heat_scale ?? 1,
    moneyCost: row.money_cost ?? 0,
    reservedPacketQty: row.reserved_packet_qty ?? 0,
    disinfoSectorId: row.disinfo_sector_id ?? null,
    disinfoDirection: row.disinfo_direction ?? null,
  };
}

export type AttackerPreview = {
  accountId: string;
  power: number;
  speed: number;
  activeJobId: string | null;
  hasServer: boolean;
  /**
   * True while Gambero onboarding step is not `done`.
   * Gates DunaTheDog's short Steal duration in estimates.
   */
  tutorialInProgress: boolean;
  /** Slow Hack / Dull Hack on this attacker. */
  virusMods?: VirusHackMods;
};

export interface FinishJobOutcome {
  view: HackJobView;
  policeRaid: PoliceRaidResult | null;
}


import type {
  AiAgentAction,
  AiAgentRiskBand,
  DisinfoDirection,
  TargetKind,
} from "@h4ck/shared";

export interface AiAgentRow {
  id: string;
  account_id: string;
  slot_index: number;
  status: "idle" | "active";
  action: AiAgentAction | null;
  risk_band: AiAgentRiskBand | null;
  duration_days: number | null;
  prepaid_cost: string | null;
  run_started_at: Date | null;
  run_ends_at: Date | null;
  pending_scam_target_kind: TargetKind | null;
  pending_scam_target_id: string | null;
  pending_scam_target_label: string | null;
  stop_reason: string | null;
  disinfo_nation_id: string | null;
  disinfo_sector_id: string | null;
  disinfo_direction: DisinfoDirection | null;
  notifications_enabled: boolean;
  data_yield_level: number;
}

export interface WorldPickRow {
  id: string;
  kind: TargetKind;
  label: string;
  sec_rating: number;
}

export interface AttackerCombatStats {
  power: number;
  speed: number;
}

/** Shared SET clause that clears an active prepaid run back to idle. */
export function clearRunFieldsSql(): string {
  return `status = 'idle',
    action = NULL,
    risk_band = NULL,
    duration_days = NULL,
    prepaid_cost = NULL,
    run_started_at = NULL,
    run_ends_at = NULL,
    pending_scam_target_kind = NULL,
    pending_scam_target_id = NULL,
    pending_scam_target_label = NULL,
    disinfo_nation_id = NULL,
    disinfo_sector_id = NULL,
    disinfo_direction = NULL`;
}

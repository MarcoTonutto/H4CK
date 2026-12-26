import type {
  AiHelperHackType,
  TargetKind,
} from "@h4ck/shared";

export interface AiHelperRow {
  id: string;
  account_id: string;
  slot_index: number;
  status: "idle" | "active";
  hack_type: AiHelperHackType | null;
  target_kind: TargetKind | null;
  target_id: string | null;
  target_label: string | null;
  packet_qty: number | null;
  disinfo_sector_id: string | null;
  disinfo_direction: "up" | "down" | null;
  duration_days: number | null;
  prepaid_cost: string | number | null;
  run_started_at: Date | null;
  run_ends_at: Date | null;
  next_attack_at: Date | null;
  last_skip_reason: string | null;
  stop_reason: string | null;
  data_yield_level: number;
  pause_level: number;
  created_at: Date;
}

export function clearHelperRunFieldsSql(): string {
  return `status = 'idle',
          duration_days = NULL,
          prepaid_cost = NULL,
          run_started_at = NULL,
          run_ends_at = NULL,
          next_attack_at = NULL`;
}

/**
 * Core H4CK action and target kind discriminators shared across modules.
 */

export type HackType =
  | "steal_data"
  | "scam"
  | "disinfo"
  | "spy"
  | "hidden_port"
  | "sabotage"
  | "block_services"
  | "electoral_interference"
  | "counter_hack";
export type TargetKind = "npc" | "player" | "company" | "state";

/** Spy unlock kinds live today; company/state reserved for a later pass. */
export type SpyTargetKind = "player" | "npc";
export const SPY_TARGET_KINDS_LIVE: readonly SpyTargetKind[] = [
  "player",
  "npc",
] as const;

export type HackJobStatus =
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled_by_police"
  /** Player cancelled before completion (full start-cost refund, no heat). */
  | "cancelled";

/** UI / search category for H4CK target picker (maps onto TargetKind). */
export type HackTargetCategory = "person" | "company" | "nation";

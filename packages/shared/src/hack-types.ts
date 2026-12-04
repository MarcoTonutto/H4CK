/**
 * Core H4CK action and target kind discriminators shared across modules.
 */

export type HackType = "steal_data" | "scam" | "disinfo";
export type TargetKind = "npc" | "player" | "company" | "state";

export type HackJobStatus =
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled_by_police";

/** UI / search category for H4CK target picker (maps onto TargetKind). */
export type HackTargetCategory = "person" | "company" | "nation";

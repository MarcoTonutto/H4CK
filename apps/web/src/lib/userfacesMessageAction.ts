/** Disabled Message reason from existing canMessage rules (no new messaging policy). */
export function messageActionDisabledReason(opts: {
  isSelf: boolean;
  canMessage: boolean;
  kind: "player" | "npc";
}): string | null {
  if (opts.isSelf) return "Cannot message yourself.";
  if (opts.canMessage) return null;
  if (opts.kind === "npc") {
    return "Direct messages are not available with this NPC.";
  }
  return "Cannot message this profile.";
}

/** Profile action reading order (desktop row and mobile 2×2). */
export const PROFILE_ACTION_ORDER = [
  "targets",
  "friends",
  "message",
  "hack",
] as const;

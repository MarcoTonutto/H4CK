import type {
  H4ckStatusResponse,
  HackTarget,
  HackType,
} from "@h4ck/shared";
import {
  BLOCK_SERVICES_COST,
  ELECTORAL_INTERFERENCE_COST,
  HIDDEN_PORT_COST,
  SABOTAGE_COST,
  SABOTAGE_PACKETS_CONSUMED,
  formatMoney,
} from "@h4ck/shared";

export function dataHeldOnTarget(t: HackTarget): number {
  return t.estimates?.scam?.packetsHeld ?? 0;
}

/** Whether a hack type can be chosen for the selected target. */
export function typeAvailability(
  hackType: HackType,
  target: HackTarget,
  status: H4ckStatusResponse,
): { available: boolean; reason: string | null } {
  // Counter-hack is a shield service: allowed even on newbie-protected targets.
  if (target.protected && hackType !== "counter_hack") {
    return {
      available: false,
      reason:
        target.protectionReason ?? "Target is under newbie protection",
    };
  }
  const held = dataHeldOnTarget(target);
  // Own company: only Counter-hack is a service you can run on it.
  if (target.kind === "company" && target.ownedByViewer === true) {
    if (hackType === "counter_hack") {
      return { available: true, reason: null };
    }
    return {
      available: false,
      reason: "Cannot target your own company.",
    };
  }
  if (hackType === "steal_data") {
    if (status.memory.blocks.stealData) {
      return { available: false, reason: "Disk full. Free Disk space first." };
    }
    return { available: true, reason: null };
  }
  if (hackType === "scam") {
    if (held < 1 && !target.hasUsableIntel) {
      return {
        available: false,
        reason: "Need data on this target (Steal first).",
      };
    }
    return { available: true, reason: null };
  }
  if (hackType === "spy") {
    if (target.kind !== "player" && target.kind !== "npc") {
      return {
        available: false,
        reason: "Spy works on players and people for now.",
      };
    }
    return { available: true, reason: null };
  }
  if (hackType === "disinfo") {
    if (target.kind !== "state") {
      return {
        available: false,
        reason: "Disinfo only works on nations.",
      };
    }
    return { available: true, reason: null };
  }
  if (hackType === "hidden_port") {
    if (status.money < HIDDEN_PORT_COST) {
      return {
        available: false,
        reason: `Need ${formatMoney(HIDDEN_PORT_COST)} money.`,
      };
    }
    return { available: true, reason: null };
  }
  if (hackType === "sabotage") {
    if (target.kind !== "company") {
      return {
        available: false,
        reason: "Sabotage only works on companies.",
      };
    }
    if (status.money < SABOTAGE_COST) {
      return {
        available: false,
        reason: `Need ${formatMoney(SABOTAGE_COST)} money.`,
      };
    }
    if (held < SABOTAGE_PACKETS_CONSUMED && !target.hasUsableIntel) {
      return {
        available: false,
        reason: `Need ${formatMoney(SABOTAGE_PACKETS_CONSUMED)} data on this company.`,
      };
    }
    if (held < SABOTAGE_PACKETS_CONSUMED) {
      return {
        available: false,
        reason: `Need ${formatMoney(SABOTAGE_PACKETS_CONSUMED)} data on this company (held ${formatMoney(held)}).`,
      };
    }
    return { available: true, reason: null };
  }
  if (hackType === "block_services") {
    if (target.kind !== "state") {
      return {
        available: false,
        reason: "Block Services only works on nations.",
      };
    }
    if (status.money < BLOCK_SERVICES_COST) {
      return {
        available: false,
        reason: `Need ${formatMoney(BLOCK_SERVICES_COST)} money.`,
      };
    }
    return { available: true, reason: null };
  }
  if (hackType === "electoral_interference") {
    if (target.kind !== "state") {
      return {
        available: false,
        reason: "Electoral Interference only works on nations.",
      };
    }
    if (status.money < ELECTORAL_INTERFERENCE_COST) {
      return {
        available: false,
        reason: `Need ${formatMoney(ELECTORAL_INTERFERENCE_COST)} money.`,
      };
    }
    return { available: true, reason: null };
  }
  if (hackType === "counter_hack") {
    if (target.kind === "player") {
      return { available: true, reason: null };
    }
    if (target.kind === "company") {
      return {
        available: false,
        reason: "Counter-hack on companies only covers your own company.",
      };
    }
    return {
      available: false,
      reason:
        "Counter-hack only works on yourself, your company, or other players.",
    };
  }
  return { available: false, reason: "Unknown hack type" };
}

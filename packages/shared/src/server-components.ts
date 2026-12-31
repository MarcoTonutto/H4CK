/**
 * ServerHub components consumed from upgrade level 10.
 * Names and levels decided by Marco on 31 December 2026.
 */

import type { ServerAxisId } from "./serverhub.js";
import { STEAL_LOOT_MAX_LEVEL } from "./steal-loot.js";

export const SERVER_COMPONENT_KINDS = [
  "hard_disk",
  "processor",
  "network_card",
  "firewall_module",
  "decoder",
] as const;

export type ServerComponentKind = (typeof SERVER_COMPONENT_KINDS)[number];

export const SERVER_COMPONENT_NAMES: Record<ServerComponentKind, string> = {
  hard_disk: "Hard Disk",
  processor: "Processor",
  network_card: "Network Card",
  firewall_module: "Firewall Module",
  decoder: "Decoder",
};

export const SERVER_AXIS_COMPONENT: Record<ServerAxisId, ServerComponentKind> = {
  memory: "hard_disk",
  power: "processor",
  speed: "network_card",
  security: "firewall_module",
  loot: "decoder",
};

/** First ServerHub level whose upgrade also consumes a component. */
export const SERVER_COMPONENT_UPGRADE_FROM_LEVEL = 10;

export const SERVER_COMPONENT_MAX_LEVEL = 5;
export const SERVER_COMPONENT_DECODER_MAX_LEVEL = 3;

export const SERVER_COMPONENT_PRICES: Record<number, number> = {
  1: 230_000,
  2: 2_300_000,
  3: 23_000_000,
  4: 230_000_000,
  5: 2_300_000_000,
};

/** Weekly Amarket pieces per connected player, before the minimum of 1. */
export const SERVER_COMPONENT_STOCK_PER_PLAYER: Record<number, number> = {
  1: 4,
  2: 2,
  3: 1,
  4: 0.5,
  5: 0.25,
};

export function isServerComponentKind(
  value: string,
): value is ServerComponentKind {
  return (SERVER_COMPONENT_KINDS as readonly string[]).includes(value);
}

export function serverComponentMaxLevel(kind: ServerComponentKind): number {
  return kind === "decoder"
    ? SERVER_COMPONENT_DECODER_MAX_LEVEL
    : SERVER_COMPONENT_MAX_LEVEL;
}

export function serverComponentPrice(level: number): number {
  const price = SERVER_COMPONENT_PRICES[level];
  if (price == null) {
    throw new Error(`No price for component level ${level}`);
  }
  return price;
}

/**
 * Component level required to raise an axis from `currentLevel` to the next.
 * Below level 10 the upgrade needs no component. From 35 the level stays 5.
 */
export function serverComponentLevelForUpgrade(
  currentLevel: number,
): number | null {
  const next = Math.max(0, Math.floor(currentLevel)) + 1;
  if (next < SERVER_COMPONENT_UPGRADE_FROM_LEVEL) return null;
  if (next >= 35) return 5;
  return Math.floor((next - 10) / 5) + 1;
}

export function serverComponentForAxisUpgrade(
  axis: ServerAxisId,
  currentLevel: number,
): { kind: ServerComponentKind; level: number } | null {
  const level = serverComponentLevelForUpgrade(currentLevel);
  if (level == null) return null;
  const kind = SERVER_AXIS_COMPONENT[axis];
  if (level > serverComponentMaxLevel(kind)) return null;
  if (axis === "loot" && currentLevel >= STEAL_LOOT_MAX_LEVEL) return null;
  return { kind, level };
}

export function serverComponentLabel(
  kind: ServerComponentKind,
  level: number,
): string {
  return `${SERVER_COMPONENT_NAMES[kind]} level ${level}`;
}

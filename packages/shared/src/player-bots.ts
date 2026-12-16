/**
 * Labeled player bots: real accounts whose public UserFaces name ends in
 * `-bot`. Rhythm numbers come from the 2026-12-16 product decision.
 */

import {
  USERFACES_NICK_MAX,
  USERFACES_NICK_MIN,
} from "./userfaces.js";

/** Visible suffix on every new bot public name; Admin may rename without it. */
export const PLAYER_BOT_NICK_SUFFIX = "-bot";

/** Official labeled roster. Names stay exactly these until Admin renames them. */
export const PLAYER_BOT_NICKS = [
  "Kayloren67-bot",
  "muchomacho-bot",
  "novaItsComing-bot",
  "Kira-bot",
  "BeastExe-bot",
] as const;

export type PlayerBotNick = (typeof PLAYER_BOT_NICKS)[number];

/** Daily manual Steal starts per bot (inclusive). */
export const PLAYER_BOT_STEALS_PER_DAY_MIN = 2;
export const PLAYER_BOT_STEALS_PER_DAY_MAX = 4;

/** Daily BigBlackMarket sales per bot (inclusive). */
export const PLAYER_BOT_SALES_PER_DAY_MIN = 1;
export const PLAYER_BOT_SALES_PER_DAY_MAX = 2;

/** Body before `-bot`: letters, numbers, underscore. */
export const PLAYER_BOT_NICK_PATTERN = /^[A-Za-z0-9_]+-bot$/;

export function isPlayerBotNick(nick: string): boolean {
  const value = nick.trim();
  return (
    value.length >= USERFACES_NICK_MIN &&
    value.length <= USERFACES_NICK_MAX &&
    PLAYER_BOT_NICK_PATTERN.test(value)
  );
}

export function isOfficialPlayerBotNick(nick: string): boolean {
  const lower = nick.trim().toLowerCase();
  return PLAYER_BOT_NICKS.some((official) => official.toLowerCase() === lower);
}

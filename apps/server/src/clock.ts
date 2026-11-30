import type { GlobalClock } from "@h4ck/shared";

/**
 * Authoritative game clock — always UTC.
 * Game day midnight = 00:00 UTC (salary boundary).
 */
export function getGlobalClock(now: Date = new Date()): GlobalClock {
  const epochMs = now.getTime();
  const nowUtc = now.toISOString();

  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  const gameDayUtc = `${y}-${m}-${d}`;
  const midnightUtc = `${gameDayUtc}T00:00:00.000Z`;

  return { nowUtc, epochMs, gameDayUtc, midnightUtc };
}

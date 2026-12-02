import type { GlobalClock } from "@h4ck/shared";

/**
 * Authoritative shared game clock (server-driven).
 * Internally uses a fixed UTC epoch so every client sees the same HH:MM and the
 * same game-day boundary; the OS status bar must NOT show "UTC" or any real-world
 * timezone / DST label — players see fictional in-world time only.
 * Game day midnight = 00:00 on that shared timeline (salary / settlement boundary).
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

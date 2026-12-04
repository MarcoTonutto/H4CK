/**
 * Shared authoritative clock payload (UTC / game day).
 */

export interface GlobalClock {
  /** ISO-8601 UTC timestamp from the authoritative server clock */
  nowUtc: string;
  /** Unix epoch milliseconds (UTC) */
  epochMs: number;
  /** Calendar date in UTC (YYYY-MM-DD) — game day boundary uses 00:00 UTC */
  gameDayUtc: string;
  /** Midnight of the current game day (00:00 UTC) as ISO string */
  midnightUtc: string;
}

/**
 * OS shell chrome status (heat bar + police lock, no salary side effects).
 */

/** Shell chrome — heat bar + police lock (no salary side effects) */
export interface OsStatusResponse {
  tracking: number;
  policeLockUntil: string | null;
  policeLocked: boolean;
  gameDayUtc: string;
  nowUtc: string;
}

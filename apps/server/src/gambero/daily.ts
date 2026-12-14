/**
 * Gambero daily jobs: retired 2026-12-14.
 * Table `gambero_daily_jobs` and historical ledger rows stay untouched.
 * These stubs keep old imports compiling and never offer or pay new dailies.
 */
import type { GamberoDailyJobView, HackJobView } from "@h4ck/shared";

/** Always null: daily offers are no longer created. */
export async function ensureDailyJob(
  _accountId: string,
  _now?: Date,
): Promise<GamberoDailyJobView | null> {
  return null;
}

/** Always null: no active daily after retirement. */
export async function getActiveDailyJob(
  _accountId: string,
  _now?: Date,
): Promise<GamberoDailyJobView | null> {
  return null;
}

export async function getActiveDailyTargetId(
  _accountId: string,
): Promise<string | null> {
  return null;
}

/** No-op: completed historical dailies are not re-paid. */
export async function onDailyHackFinished(
  _accountId: string,
  _job: HackJobView,
): Promise<void> {
  /* retired */
}

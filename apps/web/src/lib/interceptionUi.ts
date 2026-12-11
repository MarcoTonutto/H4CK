/** Player-facing Interception bar copy (API field stays `tracking`). */

export const INTERCEPTION_LABEL = "Interception";

export const INTERCEPTION_TOOLTIP =
  "Fills when hacks fail (people +10%, companies +20%, nations +50%). Full means a police raid.";

export const INTERCEPTION_FIRST_TIP =
  "This bar fills when hacks fail: +10% on people, +20% on companies, +50% on nations. Full means a police raid.";

export const INTERCEPTION_FAIL_HINT =
  "Interception went up. Failed hacks fill this bar by a fixed amount for that target type.";

export const INTERCEPTION_HIGH_HINT =
  "Backup protects data already on your Disk.";

/** Visual mid/high threshold already used on the home bar (`data-level`). */
export const INTERCEPTION_HIGH_PCT = 80;

const INTRO_STORAGE_KEY = "h4ck.interceptionIntroSeen";

export function hasSeenInterceptionIntro(): boolean {
  try {
    return window.localStorage.getItem(INTRO_STORAGE_KEY) === "1";
  } catch {
    return true;
  }
}

export function markInterceptionIntroSeen(): void {
  try {
    window.localStorage.setItem(INTRO_STORAGE_KEY, "1");
  } catch {
    // ignore quota / private mode
  }
}

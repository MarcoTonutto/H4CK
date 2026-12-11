/** Player-facing Interception bar copy (API field stays `tracking`). */

export const INTERCEPTION_LABEL = "Interception";

export const INTERCEPTION_TOOLTIP =
  "Fills when hacks fail. People about 5% to 20%, companies 15% to 50%, nations 50% to 80%, based on how hard the target was versus your power. Full means a police raid.";

export const INTERCEPTION_FIRST_TIP =
  "This bar fills when hacks fail. Harder targets versus your power mean a bigger jump (people about 5% to 20%, companies 15% to 50%, nations 50% to 80%). Full means a police raid.";

export const INTERCEPTION_FAIL_HINT =
  "Interception went up. Failed hacks fill this bar by an amount that scales with how hard that target was versus your power.";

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

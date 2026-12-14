/**
 * Keep the PWA on the latest deploy without a manual cache clear.
 *
 * Why #223 was not enough: autoUpdate + skipWaiting only reloads after the
 * browser discovers a new service worker. We only called registration.update()
 * once per hour, and never on tab focus — a long-lived OS session stayed on
 * the old shell (and its hashed assets) until a full reload / that hour tick.
 *
 * Strategy: poll /version.json (network, no-store) often and on foreground;
 * also poke registration.update(). On mismatch, show a short English notice
 * then reload (SW activated handler also reloads when the new worker claims).
 */

declare const __H4CK_BUILD_ID__: string;

export const CLIENT_BUILD_ID =
  typeof __H4CK_BUILD_ID__ !== "undefined" ? __H4CK_BUILD_ID__ : "dev";

/** How often to check while the tab stays open. */
export const UPDATE_POLL_MS = 60_000;

/** Brief pause so a mid-click / form submit can finish. */
export const RELOAD_GRACE_MS = 2_000;

const BANNER_ID = "h4ck-client-update-banner";

export type VersionPayload = { buildId: string };

export function parseVersionPayload(raw: unknown): string | null {
  if (!raw || typeof raw !== "object") return null;
  const buildId = (raw as VersionPayload).buildId;
  if (typeof buildId !== "string" || buildId.length < 1) return null;
  return buildId;
}

export function isNewerBuild(
  remoteBuildId: string,
  localBuildId: string = CLIENT_BUILD_ID,
): boolean {
  return remoteBuildId !== localBuildId;
}

function ensureBannerStyles(): void {
  if (document.getElementById("h4ck-client-update-style")) return;
  const style = document.createElement("style");
  style.id = "h4ck-client-update-style";
  style.textContent = `
#${BANNER_ID} {
  position: fixed;
  left: 12px;
  right: 12px;
  top: max(12px, env(safe-area-inset-top));
  z-index: 100000;
  padding: 12px 14px;
  border-radius: 12px;
  border: 1px solid rgba(180, 220, 255, 0.28);
  background: rgba(12, 22, 38, 0.96);
  color: #e8f1ff;
  font: 600 0.95rem/1.35 system-ui, sans-serif;
  text-align: center;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
  pointer-events: none;
}
`;
  document.head.appendChild(style);
}

export function showUpdateBanner(
  message = "Update available — reloading…",
): void {
  ensureBannerStyles();
  let el = document.getElementById(BANNER_ID);
  if (!el) {
    el = document.createElement("div");
    el.id = BANNER_ID;
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    document.body.appendChild(el);
  }
  el.textContent = message;
}

async function fetchRemoteBuildId(): Promise<string | null> {
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    return parseVersionPayload(await res.json());
  } catch {
    return null;
  }
}

let reloadScheduled = false;

export function scheduleClientReload(
  graceMs: number = RELOAD_GRACE_MS,
): void {
  if (reloadScheduled) return;
  reloadScheduled = true;
  showUpdateBanner();
  window.setTimeout(() => {
    window.location.reload();
  }, graceMs);
}

async function checkForUpdate(
  registration: ServiceWorkerRegistration | undefined,
): Promise<void> {
  if (registration) {
    try {
      await registration.update();
    } catch {
      // Network / SW errors are non-fatal; version.json is the backup signal.
    }
  }

  const remote = await fetchRemoteBuildId();
  if (!remote) return;
  if (!isNewerBuild(remote)) return;
  scheduleClientReload();
}

let watcherStarted = false;

/**
 * Start polling + foreground checks. Safe to call once after SW registration
 * (or with undefined registration when SW is unavailable).
 */
export function startClientUpdateWatcher(
  registration: ServiceWorkerRegistration | undefined,
): void {
  if (watcherStarted) return;
  watcherStarted = true;

  const run = () => {
    void checkForUpdate(registration);
  };

  run();
  window.setInterval(run, UPDATE_POLL_MS);

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") run();
  });
  window.addEventListener("focus", run);
  window.addEventListener("online", run);

  // pageshow fires on BFCache restore — treat like foreground.
  window.addEventListener("pageshow", (ev) => {
    if (ev.persisted) run();
  });
}

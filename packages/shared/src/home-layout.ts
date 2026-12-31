/**
 * Home screen layout: installed apps plus unlockable widgets, player order.
 */

import { OS_APPS, type OsAppId } from "./os-apps.js";

/**
 * Widgets gated by an installed app and shown in the reorderable home grid.
 * The H4CK countdown + Interception card lives next to the clock (decorative strip),
 * not in this list.
 */
export const HOME_WIDGET_IDS = ["bank"] as const;
export type HomeWidgetId = (typeof HOME_WIDGET_IDS)[number];

/** App that must be installed before the widget appears. */
export const HOME_WIDGET_REQUIRES_APP: Record<HomeWidgetId, OsAppId> = {
  bank: "moneybank",
};

export type HomeLayoutItem =
  | { kind: "app"; id: OsAppId }
  | { kind: "widget"; id: HomeWidgetId };

/** Stable string key stored in player_state.home_layout JSON. */
export function homeItemKey(item: HomeLayoutItem): string {
  return item.kind === "app" ? `app:${item.id}` : `widget:${item.id}`;
}

export function parseHomeItemKey(key: string): HomeLayoutItem | null {
  if (key.startsWith("app:")) {
    const id = key.slice(4);
    if (id in OS_APPS) return { kind: "app", id: id as OsAppId };
    return null;
  }
  if (key.startsWith("widget:")) {
    const id = key.slice(7);
    if ((HOME_WIDGET_IDS as readonly string[]).includes(id)) {
      return { kind: "widget", id: id as HomeWidgetId };
    }
    return null;
  }
  // Legacy bare app ids (if any older client sent them)
  if (key in OS_APPS) return { kind: "app", id: key as OsAppId };
  return null;
}

/** Default app order when the player has never rearranged the home. */
export const DEFAULT_HOME_APP_ORDER: OsAppId[] = [
  "store",
  "userfaces",
  "moneybank",
  "workworkwork",
  "h4ck",
  "serverhub",
  "bitch",
  "aiagents",
  "bigblackmarket",
  "entrepeniour",
  "globalnews23",
  "figa",
  "stockandtonic",
  "deaddropdonut",
  "syndicatecoordinator",
  "missions",
  "mail",
  "virus",
  "antivirus",
  "fakenewser",
  "aihelpers",
  "casyno",
  "amarket",
  "admin",
];

export function availableHomeWidgets(
  installedApps: readonly OsAppId[],
): HomeWidgetId[] {
  const set = new Set(installedApps);
  return HOME_WIDGET_IDS.filter((id) => set.has(HOME_WIDGET_REQUIRES_APP[id]));
}

/**
 * Merge a saved key list with currently installed apps / unlocked widgets.
 * Unknown keys are dropped. New available items append at the end
 * (apps first in DEFAULT_HOME_APP_ORDER, then widgets in HOME_WIDGET_IDS order).
 */
export function resolveHomeLayout(
  savedKeys: readonly string[] | null | undefined,
  installedApps: readonly OsAppId[],
): HomeLayoutItem[] {
  const installed = new Set(installedApps);
  const widgets = new Set(availableHomeWidgets(installedApps));

  const seen = new Set<string>();
  const out: HomeLayoutItem[] = [];

  const tryPush = (item: HomeLayoutItem) => {
    const key = homeItemKey(item);
    if (seen.has(key)) return;
    if (item.kind === "app" && !installed.has(item.id)) return;
    if (item.kind === "widget" && !widgets.has(item.id)) return;
    seen.add(key);
    out.push(item);
  };

  if (savedKeys && savedKeys.length > 0) {
    for (const raw of savedKeys) {
      const item = parseHomeItemKey(raw);
      if (item) tryPush(item);
    }
  } else {
    for (const id of DEFAULT_HOME_APP_ORDER) {
      tryPush({ kind: "app", id });
    }
  }

  for (const id of DEFAULT_HOME_APP_ORDER) {
    tryPush({ kind: "app", id });
  }
  for (const id of HOME_WIDGET_IDS) {
    tryPush({ kind: "widget", id });
  }

  return out;
}

/** Validate a client-submitted order against what the player may show. */
export function sanitizeHomeLayoutKeys(
  keys: readonly string[],
  installedApps: readonly OsAppId[],
): string[] {
  return resolveHomeLayout(keys, installedApps).map(homeItemKey);
}

/** Compact active manual hack for the home H4CK countdown card. */
export interface HomeActiveHackView {
  id: string;
  hackType: string;
  targetLabel: string;
  startedAt: string;
  endsAt: string;
}

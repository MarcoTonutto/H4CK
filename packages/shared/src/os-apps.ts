/**
 * OS home-screen app ids, labels, and legacy stub aliases.
 */

/** App ids on the OS home screen (MVP core + preinstalled + paid) */
export const OS_APP_IDS = [
  "store",
  "userfaces",
  "moneybank",
  "workworkwork",
  "h4ck",
  "serverhub",
  "bitch",
  "bigblackmarket",
  "aiagents",
  "entrepeniour",
  "globalnews23",
] as const;

export type OsAppId = (typeof OS_APP_IDS)[number];

/** @deprecated Prefer OsAppId — kept for existing shell imports */
export type StubAppId = OsAppId;
/** @deprecated Prefer OS_APP_IDS */
export const STUB_APP_IDS = OS_APP_IDS;

export const OS_APPS: Record<
  OsAppId,
  { name: string; label: string; preinstalled: boolean; system: boolean }
> = {
  userfaces: {
    name: "UserFaces",
    label: "Social",
    preinstalled: true,
    system: false,
  },
  store: { name: "Store", label: "Apps", preinstalled: true, system: true },
  moneybank: {
    name: "MoneyBank",
    label: "Bank",
    preinstalled: false,
    system: false,
  },
  workworkwork: {
    name: "WorkWorkWork",
    label: "Jobs",
    preinstalled: false,
    system: false,
  },
  h4ck: { name: "H4CK", label: "Tools", preinstalled: false, system: false },
  serverhub: {
    name: "ServerHub",
    label: "Servers",
    preinstalled: false,
    system: false,
  },
  bitch: {
    name: "B.I.T.C.H.",
    label: "Privacy",
    preinstalled: false,
    system: false,
  },
  bigblackmarket: {
    name: "BigBlackMarket",
    label: "Market",
    preinstalled: false,
    system: false,
  },
  aiagents: {
    name: "AI Agents",
    label: "Bots",
    preinstalled: false,
    system: false,
  },
  entrepeniour: {
    name: "Entrepeniour",
    label: "Company",
    preinstalled: false,
    system: false,
  },
  globalnews23: {
    name: "GlobalNews23",
    label: "News",
    preinstalled: false,
    system: false,
  },
};

/** @deprecated Prefer OS_APPS */
export const STUB_APPS = OS_APPS;

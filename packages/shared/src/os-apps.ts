/**
 * OS home-screen app ids and labels.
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
] as const;

export type OsAppId = (typeof OS_APP_IDS)[number];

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
    name: "DataCrawlers",
    label: "Crawl",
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
  figa: {
    name: "F.I.G.A.",
    label: "Arena",
    preinstalled: false,
    system: false,
  },
  stockandtonic: {
    name: "Stock&Tonic",
    label: "Stocks",
    preinstalled: false,
    system: false,
  },
  deaddropdonut: {
    name: "Dead Drop Donut",
    label: "Cover",
    preinstalled: false,
    system: false,
  },
  syndicatecoordinator: {
    name: "Syndicate Coordinator",
    label: "Crew",
    preinstalled: false,
    system: false,
  },
  missions: {
    name: "Missions",
    label: "Tasks",
    preinstalled: false,
    system: false,
  },
  mail: {
    name: "Mail",
    label: "Mail",
    preinstalled: false,
    system: false,
  },
  virus: {
    name: "Virus",
    label: "Virus",
    preinstalled: false,
    system: false,
  },
  antivirus: {
    name: "Antivirus",
    label: "Scan",
    preinstalled: false,
    system: false,
  },
  fakenewser: {
    name: "FakeNewser",
    label: "World",
    preinstalled: false,
    system: false,
  },
  aihelpers: {
    name: "AIHelpers",
    label: "Helpers",
    preinstalled: false,
    system: false,
  },
  casyno: {
    name: "Casyno",
    label: "Casyno",
    preinstalled: false,
    system: false,
  },
  amarket: {
    name: "Amarket",
    label: "Shop",
    preinstalled: false,
    system: false,
  },
  /**
   * Admin tools: installed only when the account is an admin (CLI grant).
   * Never listed in the Store catalog for other players.
   */
  admin: {
    name: "Admin",
    label: "Admin",
    preinstalled: false,
    system: true,
  },
};

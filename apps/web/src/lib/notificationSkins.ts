import {
  OS_APP_IDS,
  type OsAppId,
  type OsNotification,
  type OsNotificationKind,
} from "@h4ck/shared";

/**
 * Visual skin for an OS toast / tray row.
 * Mirrors each app’s chrome; `system` is the shell/police fallback.
 */
export type NotificationSkinId = OsAppId | "system";

const APP_SET = new Set<string>(OS_APP_IDS);

const KIND_FALLBACK: Record<OsNotificationKind, NotificationSkinId> = {
  hack_complete: "h4ck",
  salary: "moneybank",
  money_move: "moneybank",
  chat_message: "userfaces",
  police_lock: "system",
  system: "system",
  spy_probe: "userfaces",
  hidden_port_probe: "h4ck",
  company_sabotage: "entrepeniour",
  company_income_reduced: "entrepeniour",
  company_cash_negative: "entrepeniour",
  company_cash_negative_warning: "entrepeniour",
  company_auto_closed: "entrepeniour",
  nation_services_blocked: "entrepeniour",
  counter_hack_active: "h4ck",
  syndicate_invite: "syndicatecoordinator",
  syndicate_kick: "syndicatecoordinator",
  syndicate_dissolve: "syndicatecoordinator",
  syndicate_succession: "syndicatecoordinator",
  syndicate_group_attack: "syndicatecoordinator",
  syndicate_chat_message: "syndicatecoordinator",
  company_chat_message: "entrepeniour",
  syndicate_join_request: "syndicatecoordinator",
  syndicate_join_accepted: "syndicatecoordinator",
  syndicate_join_rejected: "syndicatecoordinator",
  admin_warning: "system",
  amarket_card: "bigblackmarket",
  amarket_pack: "bigblackmarket",
  mail_message: "mail",
};

/**
 * Prefer the deep-link app id emitters already set on `href.app`.
 * Police lock opens UserFaces but originates from the OS — keep a system skin.
 */
export function resolveNotificationSkin(
  n: OsNotification,
): NotificationSkinId {
  if (n.kind === "police_lock") return "system";

  const app = n.href?.app;
  if (app && APP_SET.has(app)) return app as OsAppId;

  return KIND_FALLBACK[n.kind] ?? "system";
}

/** Short English label for the skin source (banner eyebrow / tray). */
export function notificationSkinLabel(skin: NotificationSkinId): string {
  switch (skin) {
    case "h4ck":
      return "H4CK";
    case "store":
      return "Store";
    case "moneybank":
      return "MoneyBank";
    case "workworkwork":
      return "WorkWorkWork";
    case "serverhub":
      return "ServerHub";
    case "bitch":
      return "B.I.T.C.H.";
    case "bigblackmarket":
      return "BigBlackMarket";
    case "aiagents":
      return "DataCrawlers";
    case "entrepeniour":
      return "Entrepeniour";
    case "globalnews23":
      return "GlobalNews23";
    case "figa":
      return "F.I.G.A.";
    case "stockandtonic":
      return "Stock&Tonic";
    case "deaddropdonut":
      return "Dead Drop Donut";
    case "syndicatecoordinator":
      return "Syndicate Coordinator";
    case "missions":
      return "Missions";
    case "mail":
      return "Mail";
    case "virus":
      return "Virus";
    case "antivirus":
      return "Antivirus";
    case "fakenewser":
      return "FakeNewser";
    case "aihelpers":
      return "AIHelpers";
    case "casyno":
      return "Casyno";
    case "userfaces":
      return "UserFaces";
    case "admin":
      return "Admin";
    case "system":
    default:
      return "System";
  }
}

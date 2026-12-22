/**
 * OS notification kinds, deep-links, and notification list API types.
 */

import type { OsAppId } from "./os-apps.js";

/** OS shell notification kinds (idle events + chat + money) */
export const OS_NOTIFICATION_KINDS = [
  "hack_complete",
  "salary",
  "money_move",
  "chat_message",
  "police_lock",
  "system",
  "spy_probe",
  "hidden_port_probe",
  "company_sabotage",
  "company_income_reduced",
  "company_cash_negative",
  "company_cash_negative_warning",
  "company_auto_closed",
  "nation_services_blocked",
  "counter_hack_active",
  "syndicate_invite",
  "syndicate_kick",
  "syndicate_dissolve",
  "syndicate_succession",
  "syndicate_group_attack",
  "syndicate_chat_message",
  "company_chat_message",
  "syndicate_join_request",
  "syndicate_join_accepted",
  "syndicate_join_rejected",
  "admin_warning",
  "amarket_card",
  "amarket_pack",
  "mail_message",
] as const;

export type OsNotificationKind = (typeof OS_NOTIFICATION_KINDS)[number];

/** Inbox channel: messages (chat) vs alerts (everything else). */
export const OS_NOTIFICATION_CHANNELS = ["alerts", "messages", "all"] as const;
export type OsNotificationChannel = (typeof OS_NOTIFICATION_CHANNELS)[number];

/** Kinds that belong in the Messages tray (UserFaces DM only). */
export const OS_MESSAGE_NOTIFICATION_KINDS = ["chat_message"] as const;
export type OsMessageNotificationKind =
  (typeof OS_MESSAGE_NOTIFICATION_KINDS)[number];

/**
 * Kinds kept out of both Messages and Alerts trays.
 * Syndicate Cipher / company chat unread live on dedicated header icons.
 */
export const OS_SHELL_EXCLUDED_NOTIFICATION_KINDS = [
  "syndicate_chat_message",
  "company_chat_message",
] as const;

export function isMessageNotificationKind(
  kind: string,
): kind is OsMessageNotificationKind {
  return (OS_MESSAGE_NOTIFICATION_KINDS as readonly string[]).includes(kind);
}

export function isShellExcludedNotificationKind(kind: string): boolean {
  return (OS_SHELL_EXCLUDED_NOTIFICATION_KINDS as readonly string[]).includes(
    kind,
  );
}

/** Deep-link payload — chat opens UserFaces on a conversation */
export interface OsNotificationHref {
  app: OsAppId;
  conversationId?: string;
  peerNick?: string;
}

export interface OsNotification {
  id: string;
  kind: OsNotificationKind;
  title: string;
  body: string;
  createdAt: string;
  readAt: string | null;
  href: OsNotificationHref | null;
  meta: Record<string, unknown> | null;
}

export interface NotificationsListResponse {
  notifications: OsNotification[];
  /** Unread in the requested channel (`all` = alerts + messages). */
  unreadCount: number;
  unreadAlerts: number;
  unreadMessages: number;
}

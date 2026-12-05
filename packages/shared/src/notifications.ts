/**
 * OS notification kinds, deep-links, and notification list API types.
 */

import type { OsAppId } from "./os-apps.js";

/** OS shell notification kinds (idle events + chat) */
export const OS_NOTIFICATION_KINDS = [
  "hack_complete",
  "salary",
  "chat_message",
  "police_lock",
  "system",
  "spy_probe",
  "hidden_port_probe",
  "company_sabotage",
  "company_income_reduced",
  "nation_services_blocked",
  "counter_hack_active",
] as const;

export type OsNotificationKind = (typeof OS_NOTIFICATION_KINDS)[number];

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
  unreadCount: number;
}

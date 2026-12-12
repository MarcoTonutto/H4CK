/**
 * WebSocket client/server envelope types for realtime chat and notifications.
 */

import type { CompanyChatMessage } from "./company-chat.js";
import type { ChatMessage } from "./userfaces.js";
import type { OsNotification } from "./notifications.js";
import type { SyndicateChatMessage } from "./syndicate.js";

/** WebSocket client → server envelopes */
export type WsClientMessage =
  | { type: "ping" }
  | { type: "chat.send"; conversationId: string; body: string }
  | { type: "syndicate.chat.send"; body: string }
  | { type: "company.chat.send"; body: string };

/** WebSocket server → client envelopes */
export type WsServerMessage =
  | { type: "pong"; nowUtc: string }
  | { type: "ready"; accountId: string }
  | { type: "error"; error: string }
  | { type: "chat.message"; message: ChatMessage }
  | { type: "chat.sent"; message: ChatMessage }
  | { type: "syndicate.chat.message"; message: SyndicateChatMessage }
  | { type: "syndicate.chat.sent"; message: SyndicateChatMessage }
  | { type: "company.chat.message"; message: CompanyChatMessage }
  | { type: "company.chat.sent"; message: CompanyChatMessage }
  | { type: "notification"; notification: OsNotification }
  | {
      type: "notifications.unread";
      unreadAlerts: number;
      unreadMessages: number;
      /** alerts + messages (compat total) */
      unreadCount: number;
    }
  /** Missed notifications while offline / disconnected (newest first). */
  | {
      type: "notifications.catchup";
      notifications: OsNotification[];
      unreadAlerts: number;
      unreadMessages: number;
      unreadCount: number;
    }
  /** Own (or multi-tab) UserFaces profile nick/avatar changed. */
  | {
      type: "userfaces.profile";
      nick: string;
      avatarUrl: string;
      avatarId: string | null;
    };

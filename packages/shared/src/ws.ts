/**
 * WebSocket client/server envelope types for realtime chat and notifications.
 */

import type { ChatMessage } from "./userfaces.js";
import type { OsNotification } from "./notifications.js";

/** WebSocket client → server envelopes */
export type WsClientMessage =
  | { type: "ping" }
  | { type: "chat.send"; conversationId: string; body: string };

/** WebSocket server → client envelopes */
export type WsServerMessage =
  | { type: "pong"; nowUtc: string }
  | { type: "ready"; accountId: string }
  | { type: "error"; error: string }
  | { type: "chat.message"; message: ChatMessage }
  | { type: "chat.sent"; message: ChatMessage }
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
    };

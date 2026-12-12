/**
 * Player-company group chat (header tray + live WS).
 * Reuses UserFaces DM length/rate limits and Cipher history base
 * (no Quiet Channel upgrade on companies).
 */

import {
  CHAT_MESSAGE_MAX,
  CHAT_SEND_MIN_INTERVAL_MS,
} from "./userfaces.js";
import { SYNDICATE_CHAT_HISTORY_BASE } from "./syndicate.js";

/** Same cap as Cipher base history (no company Quiet Channel). */
export const COMPANY_CHAT_HISTORY_LIMIT = SYNDICATE_CHAT_HISTORY_BASE;

export const COMPANY_CHAT_MESSAGE_MAX = CHAT_MESSAGE_MAX;
export const COMPANY_CHAT_SEND_MIN_INTERVAL_MS = CHAT_SEND_MIN_INTERVAL_MS;

export interface CompanyChatMessage {
  id: string;
  companyId: string;
  senderId: string;
  senderNick: string;
  senderAvatarUrl: string;
  body: string;
  createdAt: string;
}

export interface CompanyChatHistoryResponse {
  messages: CompanyChatMessage[];
  historyLimit: number;
  companyId: string;
  companyName: string;
}

export interface CompanyChatStatusResponse {
  inCompany: boolean;
  companyId: string | null;
  companyName: string | null;
  chatUnreadCount: number;
}

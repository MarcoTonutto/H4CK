/**
 * UserFaces profiles, chat messages, mute/block/report API types.
 */

/** UserFaces nick rules (alpha) */
export const USERFACES_NICK_MIN = 3;
export const USERFACES_NICK_MAX = 24;
export const USERFACES_NICK_PATTERN = /^[A-Za-z0-9_]+$/;
/**
 * Opening a profile, chat, mute, block, or report: also accepts labeled
 * bot names that end in `-bot`. Creating or renaming a human name does not.
 */
export const USERFACES_LOOKUP_NICK_PATTERN = /^[A-Za-z0-9_-]+$/;
export const USERFACES_BIO_MAX = 160;

/** Form label for the public UserFaces name (not the login email). */
export const USERFACES_NICK_LABEL = "Public name";

/**
 * Shown under the field before any error. Explains that this is the in-game
 * public name; login stays email + password.
 */
export const USERFACES_NICK_HINT = `Your public name in the game, ${USERFACES_NICK_MIN} to ${USERFACES_NICK_MAX} characters. Letters, numbers, and underscore only. It must be unique. You sign in with email, not with this name.`;

/** Validation / API error when the public name breaks the rules above. */
export const USERFACES_NICK_INVALID_MESSAGE = `Your public name must be ${USERFACES_NICK_MIN} to ${USERFACES_NICK_MAX} characters. Use only letters, numbers, and underscore.`;
export const CHAT_MESSAGE_MAX = 500;
/** Soft client/server rate: one outbound chat message per second */
export const CHAT_SEND_MIN_INTERVAL_MS = 1000;

export const REPORT_REASONS = [
  "spam",
  "harassment",
  "scam",
  "other",
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

export interface UserFacesProfile {
  accountId: string;
  nick: string;
  bio: string;
  fame: number;
  /** Gallery id when chosen; null means nick-hash fallback. */
  avatarId?: string | null;
  /** Public avatar path (gallery or deterministic fallback). */
  avatarUrl?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserFacesMeResponse {
  profile: UserFacesProfile | null;
  mutedNicks: string[];
  blockedNicks: string[];
  /** Showcase posts on the UserFaces home feed */
  feedAvailable: true;
}

export interface UpsertProfileRequest {
  nick: string;
  bio?: string;
  /** Free gallery id, or null to clear back to nick fallback. */
  avatarId?: string | null;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderNick: string;
  body: string;
  createdAt: string;
}

export interface ChatConversationSummary {
  id: string;
  peerNick: string;
  peerAccountId: string;
  peerAvatarUrl: string;
  lastMessage: ChatMessage | null;
  muted: boolean;
  blocked: boolean;
  updatedAt: string;
}

export interface AvatarGalleryResponse {
  series: Array<{
    id: string;
    label: string;
    avatars: Array<{ id: string; url: string; index: number }>;
  }>;
}

export interface ConversationsResponse {
  conversations: ChatConversationSummary[];
}

export interface OpenConversationRequest {
  nick: string;
}

export interface SendChatMessageRequest {
  body: string;
}

export interface MessagesResponse {
  messages: ChatMessage[];
}

export interface MuteBlockRequest {
  nick: string;
}

/** Nick body for friend / attack-target add/remove (same shape as mute/block). */
export interface PersonListNickRequest {
  nick: string;
}

export interface PersonListResponse {
  results: Array<{
    kind: "player" | "npc";
    id: string;
    nick: string;
    bio: string;
    avatarUrl: string;
    fame: number | null;
  }>;
}

export interface ReportRequest {
  nick: string;
  reason: ReportReason;
  note?: string;
  messageId?: string;
}

export interface SearchProfilesResponse {
  results: Array<{
    kind: "player" | "npc";
    id: string;
    nick: string;
    bio: string;
    avatarUrl: string;
    fame: number | null;
  }>;
}

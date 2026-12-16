import type { ReactNode } from "react";
import { EntityName } from "../components/EntityName";
import { PlayerName } from "../components/PlayerName";
import { USERFACES_LOOKUP_NICK_PATTERN } from "@h4ck/shared";

/** `@Nick` tokens that match UserFaces nick rules (player, labeled bot, or profile NPC). */
const AT_NICK_RE = /@([A-Za-z0-9_-]{3,24})\b/g;

function isUserFacesNick(token: string): boolean {
  return USERFACES_LOOKUP_NICK_PATTERN.test(token);
}

/**
 * Linkify `@Nick` segments inside a plain string as {@link PlayerName}.
 * Unmatched text stays as plain strings.
 */
function renderAtNicks(text: string, keyBase: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  AT_NICK_RE.lastIndex = 0;
  while ((match = AT_NICK_RE.exec(text)) !== null) {
    const nick = match[1] ?? "";
    if (!isUserFacesNick(nick)) continue;
    if (match.index > last) {
      parts.push(text.slice(last, match.index));
    }
    parts.push(
      <PlayerName key={`${keyBase}-at-${key++}`} nick={nick} prefix="@" />,
    );
    last = match.index + match[0].length;
  }
  if (last < text.length) {
    parts.push(text.slice(last));
  }
  return parts;
}

/**
 * Renders plain chat/copy with `**…**` segments as bold {@link EntityName}
 * (safe React text nodes: entity labels, app names, and key actions from Gambero)
 * and `@Nick` as clickable {@link PlayerName}.
 * Unmatched text stays as plain strings. No HTML, no general markdown.
 */
export function renderEntityRichText(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = re.exec(text)) !== null) {
    if (match.index > last) {
      parts.push(...renderAtNicks(text.slice(last, match.index), `p-${key}`));
    }
    parts.push(<EntityName key={`e-${key++}`}>{match[1]}</EntityName>);
    last = match.index + match[0].length;
  }
  if (last < text.length) {
    parts.push(...renderAtNicks(text.slice(last), `t-${key}`));
  }
  return parts;
}

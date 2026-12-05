import type { ReactNode } from "react";
import { EntityName } from "../components/EntityName";

/**
 * Renders plain chat/copy with `**entity**` segments as bold {@link EntityName}.
 * Unmatched text stays as plain strings. No general markdown.
 */
export function renderEntityRichText(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = re.exec(text)) !== null) {
    if (match.index > last) {
      parts.push(text.slice(last, match.index));
    }
    parts.push(<EntityName key={`e-${key++}`}>{match[1]}</EntityName>);
    last = match.index + match[0].length;
  }
  if (last < text.length) {
    parts.push(text.slice(last));
  }
  return parts;
}

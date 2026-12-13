import type { ReactNode } from "react";
import { formatChatWhen } from "../lib/formatChatWhen";
import { useLiveAvatarUrl } from "../lib/userFacesAvatarCache";
import { PlayerName } from "./PlayerName";
import styles from "./ChatMessageLine.module.css";

export type ChatMessageTone = "os" | "syndicate" | "direct";

export interface ChatMessageLineProps {
  nick: string;
  avatarUrl: string;
  createdAt: string;
  /** Message body (plain string or rich text node). */
  children: ReactNode;
  /** Optional prefix for the nick (e.g. "@"). */
  namePrefix?: string;
  /** Override visible name (e.g. "You" for own direct messages). */
  nameLabel?: ReactNode;
  /** Optional action on the header row (e.g. Report). */
  trailing?: ReactNode;
  tone?: ChatMessageTone;
  className?: string;
}

/**
 * Compact chat row: avatar + name on one line, day/time (24h) on the right,
 * body below. Shared by Cipher, company chat, Syndicate channel, and DMs.
 */
export function ChatMessageLine({
  nick,
  avatarUrl,
  createdAt,
  children,
  namePrefix = "",
  nameLabel,
  trailing,
  tone = "os",
  className,
}: ChatMessageLineProps) {
  const src = useLiveAvatarUrl(nick, avatarUrl);
  const when = formatChatWhen(createdAt);
  const rootClass = className
    ? `${styles.line} ${className}`
    : styles.line;

  return (
    <div className={rootClass} data-tone={tone}>
      <img
        className={styles.avatar}
        src={src}
        alt=""
        width={28}
        height={28}
      />
      <div className={styles.main}>
        <div className={styles.header}>
          <span className={styles.nick} title={nick}>
            {nameLabel != null ? (
              nameLabel
            ) : (
              <PlayerName nick={nick} prefix={namePrefix} />
            )}
          </span>
          {when ? (
            <time className={styles.when} dateTime={createdAt}>
              {when}
            </time>
          ) : null}
          {trailing ? (
            <span className={styles.trailing}>{trailing}</span>
          ) : null}
        </div>
        <div className={styles.body}>{children}</div>
      </div>
    </div>
  );
}

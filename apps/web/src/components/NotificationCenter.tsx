import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { OsNotification } from "@h4ck/shared";
import { resolveLoadPhase } from "../lib/loadState";
import {
  notificationSkinLabel,
  resolveNotificationSkin,
  type NotificationSkinId,
} from "../lib/notificationSkins";
import { renderEntityRichText } from "../lib/richText";
import { BusyLabel, LoadingBlock } from "./Loading";
import { PlayerName } from "./PlayerName";
import styles from "./NotificationCenter.module.css";

function IconBell({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="16"
      height="16"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 9a6 6 0 0 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9" />
      <path d="M10 20a2 2 0 0 0 4 0" />
    </svg>
  );
}

function IconMessages({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="16"
      height="16"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7A2.5 2.5 0 0 1 17.5 16H9l-4 3.2V6.5Z" />
    </svg>
  );
}

/** Eyebrow: app name for skinned toasts; Police stays explicit. */
function sourceLabel(n: OsNotification, skin: NotificationSkinId): string {
  if (n.kind === "police_lock") return "Police";
  return notificationSkinLabel(skin);
}

function formatWhen(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function senderNickFrom(n: OsNotification): string | null {
  if (n.kind !== "chat_message" && n.kind !== "syndicate_chat_message") {
    return null;
  }
  const metaNick =
    n.meta && typeof n.meta.senderNick === "string"
      ? n.meta.senderNick.trim()
      : "";
  if (metaNick) return metaNick;
  const hrefNick = n.href?.peerNick?.trim();
  if (hrefNick) return hrefNick;
  const match = /^Message from @(.+)$/i.exec(n.title.trim());
  return match?.[1]?.trim() || null;
}

function avatarLetter(nick: string): string {
  return (nick.trim()[0] ?? "?").toUpperCase();
}

function SenderAvatar({ nick }: { nick: string }) {
  return (
    <span
      className={styles.senderAvatar}
      aria-hidden="true"
      title={`@${nick}`}
    >
      {avatarLetter(nick)}
    </span>
  );
}

interface TrayBellProps {
  unreadCount: number;
  open: boolean;
  onToggle: () => void;
  items: OsNotification[];
  onSelect: (n: OsNotification) => void;
  onMarkAllRead: () => void;
  loading?: boolean;
  settled?: boolean;
  markAllBusy?: boolean;
  trayTitle: string;
  emptyLabel: string;
  ariaName: string;
  icon: ReactNode;
}

function TrayBell({
  unreadCount,
  open,
  onToggle,
  items,
  onSelect,
  onMarkAllRead,
  loading = false,
  settled = false,
  markAllBusy = false,
  trayTitle,
  emptyLabel,
  ariaName,
  icon,
}: TrayBellProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const trayRef = useRef<HTMLDivElement>(null);
  const trayId = useId();
  const listPhase = resolveLoadPhase({
    loading,
    settled,
    isEmpty: items.length === 0,
  });

  useEffect(() => {
    if (!open) return;
    function close() {
      if (open) onToggle();
    }
    function onPointerDown(event: MouseEvent | PointerEvent) {
      const target = event.target as Node;
      if (
        wrapRef.current?.contains(target) ||
        trayRef.current?.contains(target)
      ) {
        return;
      }
      close();
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") close();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onToggle]);

  const badge =
    unreadCount > 99 ? "99+" : unreadCount > 0 ? String(unreadCount) : null;

  const tray =
    open && typeof document !== "undefined"
      ? createPortal(
          <>
            <button
              type="button"
              className={styles.trayScrim}
              aria-label={`Close ${trayTitle}`}
              onClick={() => onToggle()}
            />
            <div
              ref={trayRef}
              id={trayId}
              className={styles.tray}
              role="dialog"
              aria-label={trayTitle}
            >
              <div className={styles.trayHead}>
                <p className={styles.trayTitle}>{trayTitle}</p>
                <button
                  type="button"
                  className={styles.markAll}
                  onClick={onMarkAllRead}
                  disabled={unreadCount === 0 || markAllBusy}
                  aria-busy={markAllBusy}
                >
                  <BusyLabel
                    busy={markAllBusy}
                    idle="Mark all read"
                    pending="Marking…"
                  />
                </button>
              </div>
              <div className={styles.list}>
                {listPhase === "loading" || listPhase === "idle" ? (
                  <LoadingBlock label="Loading…" size={16} />
                ) : null}
                {listPhase === "empty" ? (
                  <p className={styles.empty}>{emptyLabel}</p>
                ) : null}
                {listPhase === "ready"
                  ? items.map((n) => {
                      const sender = senderNickFrom(n);
                      const skin = resolveNotificationSkin(n);
                      return (
                        <button
                          key={n.id}
                          type="button"
                          data-skin={skin}
                          className={`${styles.row}${n.readAt ? "" : ` ${styles.rowUnread}`}${sender ? ` ${styles.rowWithAvatar}` : ""}`}
                          onClick={() => onSelect(n)}
                        >
                          {sender ? <SenderAvatar nick={sender} /> : null}
                          <span className={styles.rowCopy}>
                            <span className={styles.rowTitle}>
                              {sourceLabel(n, skin)} ·{" "}
                              {sender ? (
                                <>
                                  Message from{" "}
                                  <PlayerName nick={sender} prefix="@" />
                                </>
                              ) : (
                                renderEntityRichText(n.title)
                              )}
                            </span>
                            {n.body ? (
                              <span className={styles.rowBody}>
                                {renderEntityRichText(n.body)}
                              </span>
                            ) : null}
                            <span className={styles.rowMeta}>
                              {formatWhen(n.createdAt)}
                            </span>
                          </span>
                        </button>
                      );
                    })
                  : null}
              </div>
            </div>
          </>,
          document.body,
        )
      : null;

  return (
    <div className={styles.bellWrap} ref={wrapRef}>
      <button
        type="button"
        className={styles.bell}
        aria-label={
          unreadCount > 0 ? `${ariaName}, ${unreadCount} unread` : ariaName
        }
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={trayId}
        onClick={onToggle}
      >
        {icon}
        {badge ? <span className={styles.badge}>{badge}</span> : null}
      </button>
      {tray}
    </div>
  );
}

interface BellProps {
  unreadCount: number;
  open: boolean;
  onToggle: () => void;
  items: OsNotification[];
  onSelect: (n: OsNotification) => void;
  onMarkAllRead: () => void;
  loading?: boolean;
  settled?: boolean;
  markAllBusy?: boolean;
}

export function NotificationBell(props: BellProps) {
  return (
    <TrayBell
      {...props}
      trayTitle="Notifications"
      emptyLabel="No notifications yet."
      ariaName="Notifications"
      icon={<IconBell className={styles.bellIcon} />}
    />
  );
}

export function MessagesBell(props: BellProps) {
  return (
    <TrayBell
      {...props}
      trayTitle="Messages"
      emptyLabel="No messages yet."
      ariaName="Messages"
      icon={<IconMessages className={styles.bellIcon} />}
    />
  );
}

interface BannerProps {
  notification: OsNotification | null;
  onActivate: (n: OsNotification) => void;
  onDismiss: () => void;
}

export function NotificationBanner({
  notification,
  onActivate,
  onDismiss,
}: BannerProps) {
  useEffect(() => {
    if (!notification) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onDismiss();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [notification, onDismiss]);

  if (!notification) return null;
  const sender = senderNickFrom(notification);
  const skin = resolveNotificationSkin(notification);
  return (
    <div className={styles.bannerHost} role="status" aria-live="polite">
      <div className={styles.banner} data-skin={skin}>
        {sender ? <SenderAvatar nick={sender} /> : null}
        <button
          type="button"
          className={styles.bannerMain}
          onClick={() => onActivate(notification)}
        >
          <span className={styles.bannerKind}>
            {sourceLabel(notification, skin)}
          </span>
          <span className={styles.bannerTitle}>
            {sender ? (
              <>
                Message from <PlayerName nick={sender} prefix="@" />
              </>
            ) : (
              renderEntityRichText(notification.title)
            )}
          </span>
          {notification.body ? (
            <span className={styles.bannerBody}>
              {renderEntityRichText(notification.body)}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          className={styles.bannerClose}
          aria-label="Dismiss notification"
          onClick={onDismiss}
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
    </div>
  );
}

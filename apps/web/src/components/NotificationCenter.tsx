import { useEffect, useId, useRef } from "react";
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
  if (n.kind !== "chat_message") return null;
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

export function NotificationBell({
  unreadCount,
  open,
  onToggle,
  items,
  onSelect,
  onMarkAllRead,
  loading = false,
  settled = false,
  markAllBusy = false,
}: BellProps) {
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
          <div
            ref={trayRef}
            id={trayId}
            className={styles.tray}
            role="dialog"
            aria-label="Notification log"
          >
            <div className={styles.trayHead}>
              <p className={styles.trayTitle}>Notifications</p>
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
                <p className={styles.empty}>No notifications yet.</p>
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
                            {sourceLabel(n, skin)} · {n.title}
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
          </div>,
          document.body,
        )
      : null;

  return (
    <div className={styles.bellWrap} ref={wrapRef}>
      <button
        type="button"
        className={styles.bell}
        aria-label={
          unreadCount > 0
            ? `Notifications, ${unreadCount} unread`
            : "Notifications"
        }
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={trayId}
        onClick={onToggle}
      >
        <IconBell className={styles.bellIcon} />
        {badge ? <span className={styles.badge}>{badge}</span> : null}
      </button>
      {tray}
    </div>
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
          <span className={styles.bannerTitle}>{notification.title}</span>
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

import { useCallback, useEffect, useRef, useState } from "react";
import {
  isMessageNotificationKind,
  type OsNotification,
  type WsServerMessage,
} from "@h4ck/shared";
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  wsUrl,
} from "../api/client";
import { rememberAvatarUrl } from "../lib/userFacesAvatarCache";
import { publishCompanyChatMessage } from "../lib/companyChatLive";
import { publishSyndicateChatMessage } from "../lib/syndicateChatLive";

/** Cap catch-up toasts so a long offline stretch does not flood the shell. */
const MAX_CATCHUP_BANNERS = 3;
const BANNER_MS = 6500;
const WS_RECONNECT_MIN_MS = 800;
const WS_RECONNECT_MAX_MS = 15_000;

function sortByNewest(items: OsNotification[]): OsNotification[] {
  return [...items].sort(
    (a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

function mergeById(
  prev: OsNotification[],
  incoming: OsNotification[],
  cap = 40,
): OsNotification[] {
  const byId = new Map(prev.map((n) => [n.id, n]));
  for (const n of incoming) byId.set(n.id, n);
  return sortByNewest(Array.from(byId.values())).slice(0, cap);
}

export function useOsNotifications(enabled: boolean) {
  const [alertItems, setAlertItems] = useState<OsNotification[]>([]);
  const [messageItems, setMessageItems] = useState<OsNotification[]>([]);
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [banner, setBanner] = useState<OsNotification | null>(null);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [messagesOpen, setMessagesOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [settled, setSettled] = useState(false);
  const [markAllAlertsBusy, setMarkAllAlertsBusy] = useState(false);
  const [markAllMessagesBusy, setMarkAllMessagesBusy] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bannerQueue = useRef<OsNotification[]>([]);
  const toastedIds = useRef(new Set<string>());
  const reconnectAttempt = useRef(0);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const disposed = useRef(false);

  const applyCounts = useCallback(
    (alerts: number, messages: number) => {
      setUnreadAlerts(alerts);
      setUnreadMessages(messages);
    },
    [],
  );

  const ingestNotifications = useCallback((notifications: OsNotification[]) => {
    const alerts = notifications.filter(
      (n) => !isMessageNotificationKind(n.kind),
    );
    const messages = notifications.filter((n) =>
      isMessageNotificationKind(n.kind),
    );
    if (alerts.length > 0) {
      setAlertItems((prev) => mergeById(prev, alerts));
    }
    if (messages.length > 0) {
      setMessageItems((prev) => mergeById(prev, messages));
    }
  }, []);

  const reload = useCallback(async () => {
    const [alertsRes, messagesRes] = await Promise.all([
      fetchNotifications(40, "alerts"),
      fetchNotifications(40, "messages"),
    ]);
    setAlertItems(alertsRes.notifications);
    setMessageItems(messagesRes.notifications);
    applyCounts(
      alertsRes.unreadAlerts,
      alertsRes.unreadMessages,
    );
    setSettled(true);
    return { alertsRes, messagesRes };
  }, [applyCounts]);

  const clearBannerTimer = useCallback(() => {
    if (bannerTimer.current) {
      clearTimeout(bannerTimer.current);
      bannerTimer.current = null;
    }
  }, []);

  const presentNextBanner = useCallback(() => {
    clearBannerTimer();
    const next = bannerQueue.current.shift() ?? null;
    setBanner(next);
    if (!next) return;
    bannerTimer.current = setTimeout(() => {
      bannerTimer.current = null;
      presentNextBanner();
    }, BANNER_MS);
  }, [clearBannerTimer]);

  const enqueueBanners = useCallback(
    (notifications: OsNotification[], opts?: { live?: boolean }) => {
      const fresh = notifications.filter((n) => {
        if (toastedIds.current.has(n.id)) return false;
        toastedIds.current.add(n.id);
        return true;
      });
      if (fresh.length === 0) return;

      if (opts?.live) {
        bannerQueue.current = [];
        clearBannerTimer();
        setBanner(fresh[0]!);
        bannerTimer.current = setTimeout(() => {
          bannerTimer.current = null;
          presentNextBanner();
        }, BANNER_MS);
        return;
      }

      const wasEmpty = bannerQueue.current.length === 0 && !bannerTimer.current;
      bannerQueue.current.push(...fresh);
      if (wasEmpty) {
        presentNextBanner();
      }
    },
    [clearBannerTimer, presentNextBanner],
  );

  const mergeCatchup = useCallback(
    (
      notifications: OsNotification[],
      nextAlerts: number,
      nextMessages: number,
    ) => {
      if (notifications.length > 0) {
        ingestNotifications(notifications);
      }
      applyCounts(nextAlerts, nextMessages);
      enqueueBanners(notifications.slice(0, MAX_CATCHUP_BANNERS));
    },
    [applyCounts, enqueueBanners, ingestNotifications],
  );

  useEffect(() => {
    if (!enabled) {
      disposed.current = true;
      setAlertItems([]);
      setMessageItems([]);
      setUnreadAlerts(0);
      setUnreadMessages(0);
      setBanner(null);
      setAlertsOpen(false);
      setMessagesOpen(false);
      setLoading(false);
      setSettled(false);
      setMarkAllAlertsBusy(false);
      setMarkAllMessagesBusy(false);
      bannerQueue.current = [];
      toastedIds.current.clear();
      clearBannerTimer();
      if (reconnectTimer.current) {
        clearTimeout(reconnectTimer.current);
        reconnectTimer.current = null;
      }
      wsRef.current?.close();
      wsRef.current = null;
      return;
    }

    disposed.current = false;
    reconnectAttempt.current = 0;

    let cancelled = false;
    setLoading(true);
    void reload()
      .catch(() => {
        if (!cancelled) setSettled(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    function scheduleReconnect() {
      if (disposed.current) return;
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      const attempt = reconnectAttempt.current;
      const delay = Math.min(
        WS_RECONNECT_MAX_MS,
        WS_RECONNECT_MIN_MS * 2 ** attempt,
      );
      reconnectAttempt.current = attempt + 1;
      reconnectTimer.current = setTimeout(() => {
        reconnectTimer.current = null;
        openSocket();
      }, delay);
    }

    function openSocket() {
      if (disposed.current) return;
      const socket = new WebSocket(wsUrl());
      wsRef.current = socket;

      socket.onopen = () => {
        reconnectAttempt.current = 0;
      };

      socket.onmessage = (event) => {
        let payload: WsServerMessage;
        try {
          payload = JSON.parse(String(event.data)) as WsServerMessage;
        } catch {
          return;
        }

        if (payload.type === "notification") {
          const n = payload.notification;
          ingestNotifications([n]);
          setSettled(true);
          enqueueBanners([n], { live: true });
        }

        if (payload.type === "notifications.unread") {
          applyCounts(payload.unreadAlerts, payload.unreadMessages);
        }

        if (payload.type === "notifications.catchup") {
          mergeCatchup(
            payload.notifications,
            payload.unreadAlerts,
            payload.unreadMessages,
          );
        }

        if (payload.type === "userfaces.profile") {
          rememberAvatarUrl(payload.nick, payload.avatarUrl);
        }

        if (
          payload.type === "syndicate.chat.message" ||
          payload.type === "syndicate.chat.sent"
        ) {
          publishSyndicateChatMessage(payload.message);
        }
        if (
          payload.type === "company.chat.message" ||
          payload.type === "company.chat.sent"
        ) {
          publishCompanyChatMessage(payload.message);
        }
      };

      socket.onclose = (event) => {
        if (wsRef.current === socket) wsRef.current = null;
        if (event.code === 4001) {
          window.dispatchEvent(new Event("h4ck:session-revoked"));
        }
        scheduleReconnect();
      };

      socket.onerror = () => {
        // onclose follows; reconnect there
      };
    }

    openSocket();

    const ping = setInterval(() => {
      const socket = wsRef.current;
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: "ping" }));
      }
    }, 25_000);

    return () => {
      cancelled = true;
      disposed.current = true;
      clearInterval(ping);
      clearBannerTimer();
      if (reconnectTimer.current) {
        clearTimeout(reconnectTimer.current);
        reconnectTimer.current = null;
      }
      const socket = wsRef.current;
      wsRef.current = null;
      if (socket) {
        socket.onclose = null;
        socket.close();
      }
    };
  }, [
    enabled,
    reload,
    enqueueBanners,
    mergeCatchup,
    clearBannerTimer,
    applyCounts,
    ingestNotifications,
  ]);

  const dismissBanner = useCallback(() => {
    clearBannerTimer();
    presentNextBanner();
  }, [clearBannerTimer, presentNextBanner]);

  const markRead = useCallback(async (id: string) => {
    try {
      const { notification } = await markNotificationRead(id);
      const patch = (prev: OsNotification[]) =>
        prev.map((n) => (n.id === id ? notification : n));
      if (isMessageNotificationKind(notification.kind)) {
        setMessageItems(patch);
      } else {
        setAlertItems(patch);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const markAllAlertsRead = useCallback(async () => {
    if (markAllAlertsBusy) return;
    setMarkAllAlertsBusy(true);
    try {
      const counts = await markAllNotificationsRead("alerts");
      setAlertItems((prev) =>
        prev.map((n) =>
          n.readAt ? n : { ...n, readAt: new Date().toISOString() },
        ),
      );
      applyCounts(counts.unreadAlerts, counts.unreadMessages);
      bannerQueue.current = bannerQueue.current.filter((n) =>
        isMessageNotificationKind(n.kind),
      );
      if (banner && !isMessageNotificationKind(banner.kind)) {
        clearBannerTimer();
        presentNextBanner();
      }
    } catch {
      /* ignore */
    } finally {
      setMarkAllAlertsBusy(false);
    }
  }, [
    applyCounts,
    banner,
    clearBannerTimer,
    markAllAlertsBusy,
    presentNextBanner,
  ]);

  const markAllMessagesRead = useCallback(async () => {
    if (markAllMessagesBusy) return;
    setMarkAllMessagesBusy(true);
    try {
      const counts = await markAllNotificationsRead("messages");
      setMessageItems((prev) =>
        prev.map((n) =>
          n.readAt ? n : { ...n, readAt: new Date().toISOString() },
        ),
      );
      applyCounts(counts.unreadAlerts, counts.unreadMessages);
      bannerQueue.current = bannerQueue.current.filter(
        (n) => !isMessageNotificationKind(n.kind),
      );
      if (banner && isMessageNotificationKind(banner.kind)) {
        clearBannerTimer();
        presentNextBanner();
      }
    } catch {
      /* ignore */
    } finally {
      setMarkAllMessagesBusy(false);
    }
  }, [
    applyCounts,
    banner,
    clearBannerTimer,
    markAllMessagesBusy,
    presentNextBanner,
  ]);

  const setAlertsTrayOpen = useCallback((open: boolean) => {
    setAlertsOpen(open);
    if (open) setMessagesOpen(false);
  }, []);

  const setMessagesTrayOpen = useCallback((open: boolean) => {
    setMessagesOpen(open);
    if (open) setAlertsOpen(false);
  }, []);

  return {
    alertItems,
    messageItems,
    unreadAlerts,
    unreadMessages,
    /** @deprecated total unread; prefer unreadAlerts / unreadMessages */
    unreadCount: unreadAlerts + unreadMessages,
    banner,
    alertsOpen,
    messagesOpen,
    setAlertsOpen: setAlertsTrayOpen,
    setMessagesOpen: setMessagesTrayOpen,
    /** Compat alias for the alerts tray */
    trayOpen: alertsOpen,
    setTrayOpen: setAlertsTrayOpen,
    dismissBanner,
    markRead,
    markAllAlertsRead,
    markAllMessagesRead,
    markAllRead: markAllAlertsRead,
    reload,
    loading,
    settled,
    markAllAlertsBusy,
    markAllMessagesBusy,
    markAllBusy: markAllAlertsBusy,
  };
}

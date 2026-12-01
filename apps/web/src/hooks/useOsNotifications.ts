import { useCallback, useEffect, useRef, useState } from "react";
import type { OsNotification, WsServerMessage } from "@h4ck/shared";
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  wsUrl,
} from "../api/client";

/** Cap catch-up toasts so a long offline stretch does not flood the shell. */
const MAX_CATCHUP_BANNERS = 3;
const BANNER_MS = 6500;
const WS_RECONNECT_MIN_MS = 800;
const WS_RECONNECT_MAX_MS = 15_000;

export function useOsNotifications(enabled: boolean) {
  const [items, setItems] = useState<OsNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [banner, setBanner] = useState<OsNotification | null>(null);
  const [trayOpen, setTrayOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [settled, setSettled] = useState(false);
  const [markAllBusy, setMarkAllBusy] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bannerQueue = useRef<OsNotification[]>([]);
  const toastedIds = useRef(new Set<string>());
  const reconnectAttempt = useRef(0);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const disposed = useRef(false);

  const reload = useCallback(async () => {
    const res = await fetchNotifications();
    setItems(res.notifications);
    setUnreadCount(res.unreadCount);
    setSettled(true);
    return res;
  }, []);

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
        // Live events jump the queue — show immediately.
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
        // Defer so React can paint the shell before the first catch-up toast.
        presentNextBanner();
      }
    },
    [clearBannerTimer, presentNextBanner],
  );

  const mergeCatchup = useCallback(
    (notifications: OsNotification[], nextUnread: number) => {
      if (notifications.length > 0) {
        setItems((prev) => {
          const byId = new Map(prev.map((n) => [n.id, n]));
          for (const n of notifications) byId.set(n.id, n);
          return Array.from(byId.values())
            .sort(
              (a, b) =>
                new Date(b.createdAt).getTime() -
                new Date(a.createdAt).getTime(),
            )
            .slice(0, 40);
        });
      }
      setUnreadCount(nextUnread);
      enqueueBanners(notifications.slice(0, MAX_CATCHUP_BANNERS));
    },
    [enqueueBanners],
  );

  useEffect(() => {
    if (!enabled) {
      disposed.current = true;
      setItems([]);
      setUnreadCount(0);
      setBanner(null);
      setTrayOpen(false);
      setLoading(false);
      setSettled(false);
      setMarkAllBusy(false);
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
    // Tray/badge from REST; toasts come from WS catch-up / live push.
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
          setItems((prev) =>
            [n, ...prev.filter((x) => x.id !== n.id)].slice(0, 40),
          );
          setSettled(true);
          enqueueBanners([n], { live: true });
        }

        if (payload.type === "notifications.unread") {
          setUnreadCount(payload.unreadCount);
        }

        if (payload.type === "notifications.catchup") {
          mergeCatchup(payload.notifications, payload.unreadCount);
        }
      };

      socket.onclose = () => {
        if (wsRef.current === socket) wsRef.current = null;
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
  ]);

  const dismissBanner = useCallback(() => {
    clearBannerTimer();
    presentNextBanner();
  }, [clearBannerTimer, presentNextBanner]);

  const markRead = useCallback(async (id: string) => {
    try {
      const { notification } = await markNotificationRead(id);
      setItems((prev) =>
        prev.map((n) => (n.id === id ? notification : n)),
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      /* ignore */
    }
  }, []);

  const markAllRead = useCallback(async () => {
    if (markAllBusy) return;
    setMarkAllBusy(true);
    try {
      await markAllNotificationsRead();
      setItems((prev) =>
        prev.map((n) =>
          n.readAt ? n : { ...n, readAt: new Date().toISOString() },
        ),
      );
      setUnreadCount(0);
      bannerQueue.current = [];
      clearBannerTimer();
      setBanner(null);
    } catch {
      /* ignore */
    } finally {
      setMarkAllBusy(false);
    }
  }, [clearBannerTimer, markAllBusy]);

  return {
    items,
    unreadCount,
    banner,
    trayOpen,
    setTrayOpen,
    dismissBanner,
    markRead,
    markAllRead,
    reload,
    loading,
    settled,
    markAllBusy,
  };
}

import { useCallback, useEffect, useRef, useState } from "react";
import type { OsNotification, WsServerMessage } from "@h4ck/shared";
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  wsUrl,
} from "../api/client";

export function useOsNotifications(enabled: boolean) {
  const [items, setItems] = useState<OsNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [banner, setBanner] = useState<OsNotification | null>(null);
  const [trayOpen, setTrayOpen] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const bannerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reload = useCallback(async () => {
    const res = await fetchNotifications();
    setItems(res.notifications);
    setUnreadCount(res.unreadCount);
    return res;
  }, []);

  const showBanner = useCallback((notification: OsNotification) => {
    setBanner(notification);
    if (bannerTimer.current) clearTimeout(bannerTimer.current);
    bannerTimer.current = setTimeout(() => setBanner(null), 6500);
  }, []);

  useEffect(() => {
    if (!enabled) {
      setItems([]);
      setUnreadCount(0);
      setBanner(null);
      setTrayOpen(false);
      return;
    }

    let cancelled = false;
    void reload().catch(() => undefined);

    const socket = new WebSocket(wsUrl());
    wsRef.current = socket;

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
        showBanner(n);
      }
      if (payload.type === "notifications.unread") {
        setUnreadCount(payload.unreadCount);
      }
    };

    const ping = setInterval(() => {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: "ping" }));
      }
    }, 25_000);

    return () => {
      cancelled = true;
      clearInterval(ping);
      if (bannerTimer.current) clearTimeout(bannerTimer.current);
      socket.close();
      wsRef.current = null;
      void cancelled;
    };
  }, [enabled, reload, showBanner]);

  const dismissBanner = useCallback(() => {
    if (bannerTimer.current) clearTimeout(bannerTimer.current);
    bannerTimer.current = null;
    setBanner(null);
  }, []);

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
    try {
      await markAllNotificationsRead();
      setItems((prev) =>
        prev.map((n) =>
          n.readAt ? n : { ...n, readAt: new Date().toISOString() },
        ),
      );
      setUnreadCount(0);
    } catch {
      /* ignore */
    }
  }, []);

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
  };
}

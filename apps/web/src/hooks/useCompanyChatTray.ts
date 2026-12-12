import { useCallback, useEffect, useRef, useState } from "react";
import {
  COMPANY_CHAT_MESSAGE_MAX,
  type CompanyChatMessage,
} from "@h4ck/shared";
import {
  fetchCompanyChat,
  fetchCompanyChatStatus,
  markCompanyChatRead,
  sendCompanyChat,
} from "../api/client";
import { subscribeCompanyChatMessage } from "../lib/companyChatLive";

/**
 * Header company chat tray: employment, unread badge, live messages.
 */
export function useCompanyChatTray(enabled: boolean) {
  const [inCompany, setInCompany] = useState(false);
  const [companyName, setCompanyName] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<CompanyChatMessage[]>([]);
  const [historyLimit, setHistoryLimit] = useState(50);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [settled, setSettled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const openRef = useRef(open);
  openRef.current = open;

  const refreshMembership = useCallback(async () => {
    if (!enabled) {
      setInCompany(false);
      setCompanyName(null);
      setUnreadCount(0);
      return;
    }
    try {
      const status = await fetchCompanyChatStatus();
      setInCompany(status.inCompany);
      setCompanyName(status.companyName);
      setUnreadCount(status.inCompany ? status.chatUnreadCount : 0);
      if (!status.inCompany) {
        setOpen(false);
        setMessages([]);
      }
    } catch {
      setInCompany(false);
      setCompanyName(null);
      setUnreadCount(0);
    }
  }, [enabled]);

  useEffect(() => {
    void refreshMembership();
  }, [refreshMembership]);

  const loadChat = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchCompanyChat();
      setMessages(res.messages);
      setHistoryLimit(res.historyLimit);
      setCompanyName(res.companyName);
      setUnreadCount(0);
      setSettled(true);
      await markCompanyChatRead().catch(() => undefined);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load company chat",
      );
      setSettled(true);
      await refreshMembership();
    } finally {
      setLoading(false);
    }
  }, [refreshMembership]);

  useEffect(() => {
    if (!open) return;
    void loadChat();
  }, [open, loadChat]);

  useEffect(() => {
    return subscribeCompanyChatMessage((message) => {
      if (openRef.current) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === message.id)) return prev;
          const next = [...prev, message];
          return next.length > historyLimit
            ? next.slice(next.length - historyLimit)
            : next;
        });
        void markCompanyChatRead().catch(() => undefined);
        setUnreadCount(0);
      } else {
        setInCompany(true);
        setUnreadCount((n) => n + 1);
      }
    });
  }, [historyLimit]);

  const toggle = useCallback(() => {
    setOpen((v) => !v);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
  }, []);

  const send = useCallback(async () => {
    const body = draft.trim();
    if (!body || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { message } = await sendCompanyChat(body);
      setDraft("");
      setMessages((prev) => {
        if (prev.some((m) => m.id === message.id)) return prev;
        return [...prev, message];
      });
      setUnreadCount(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Send failed");
    } finally {
      setBusy(false);
    }
  }, [draft, busy]);

  const setDraftClamped = useCallback((value: string) => {
    setDraft(value.slice(0, COMPANY_CHAT_MESSAGE_MAX));
  }, []);

  return {
    inCompany,
    companyName,
    unreadCount,
    open,
    toggle,
    close,
    messages,
    historyLimit,
    draft,
    setDraft: setDraftClamped,
    loading,
    settled,
    busy,
    error,
    send,
    refreshMembership,
    maxMessageLength: COMPANY_CHAT_MESSAGE_MAX,
  };
}

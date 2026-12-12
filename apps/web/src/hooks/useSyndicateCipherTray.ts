import { useCallback, useEffect, useRef, useState } from "react";
import {
  SYNDICATE_CHAT_MESSAGE_MAX,
  type SyndicateChatMessage,
} from "@h4ck/shared";
import {
  fetchSyndicate,
  fetchSyndicateChat,
  markSyndicateChatRead,
  sendSyndicateChat,
} from "../api/client";
import { subscribeSyndicateChatMessage } from "../lib/syndicateChatLive";

/**
 * Header Cipher tray: membership, unread badge, live messages.
 */
export function useSyndicateCipherTray(enabled: boolean) {
  const [inSyndicate, setInSyndicate] = useState(false);
  const [syndicateName, setSyndicateName] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<SyndicateChatMessage[]>([]);
  const [historyLimit, setHistoryLimit] = useState(50);
  const [mutedUntil, setMutedUntil] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(false);
  const [settled, setSettled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const openRef = useRef(open);
  openRef.current = open;

  const refreshMembership = useCallback(async () => {
    if (!enabled) {
      setInSyndicate(false);
      setSyndicateName(null);
      setUnreadCount(0);
      return;
    }
    try {
      const status = await fetchSyndicate();
      setInSyndicate(status.inSyndicate);
      setSyndicateName(status.syndicate?.name ?? null);
      setUnreadCount(status.inSyndicate ? status.chatUnreadCount : 0);
      if (!status.inSyndicate) {
        setOpen(false);
        setMessages([]);
      }
    } catch {
      setInSyndicate(false);
      setSyndicateName(null);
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
      const res = await fetchSyndicateChat();
      setMessages(res.messages);
      setHistoryLimit(res.historyLimit);
      setMutedUntil(res.myMutedUntil);
      setUnreadCount(0);
      setSettled(true);
      await markSyndicateChatRead().catch(() => undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Cipher");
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
    return subscribeSyndicateChatMessage((message) => {
      if (openRef.current) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === message.id)) return prev;
          const next = [...prev, message];
          return next.length > historyLimit
            ? next.slice(next.length - historyLimit)
            : next;
        });
        void markSyndicateChatRead().catch(() => undefined);
        setUnreadCount(0);
      } else {
        setInSyndicate(true);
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
    if (!body || busy || mutedUntil) return;
    setBusy(true);
    setError(null);
    try {
      const { message } = await sendSyndicateChat(body);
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
  }, [draft, busy, mutedUntil]);

  const setDraftClamped = useCallback((value: string) => {
    setDraft(value.slice(0, SYNDICATE_CHAT_MESSAGE_MAX));
  }, []);

  return {
    inSyndicate,
    syndicateName,
    unreadCount,
    open,
    toggle,
    close,
    messages,
    historyLimit,
    mutedUntil,
    draft,
    setDraft: setDraftClamped,
    loading,
    settled,
    busy,
    error,
    send,
    refreshMembership,
    maxMessageLength: SYNDICATE_CHAT_MESSAGE_MAX,
  };
}

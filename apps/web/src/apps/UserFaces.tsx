import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ChatConversationSummary,
  ChatMessage,
  ReportReason,
  UserFacesMeResponse,
  UserFacesProfile,
  WsServerMessage,
} from "@h4ck/shared";
import { REPORT_REASONS } from "@h4ck/shared";
import {
  blockNick,
  fetchConversations,
  fetchUserFacesMe,
  fetchUserFacesMessages,
  muteNick,
  openConversation,
  reportNick,
  searchUserFaces,
  sendChatMessageHttp,
  unblockNick,
  unmuteNick,
  upsertUserFacesProfile,
  wsUrl,
} from "../api/client";
import styles from "./UserFaces.module.css";

interface Props {
  onClose: () => void;
}

type Tab = "chats" | "profile" | "find";

export function UserFacesApp({ onClose }: Props) {
  const [me, setMe] = useState<UserFacesMeResponse | null>(null);
  const [tab, setTab] = useState<Tab>("chats");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [nickDraft, setNickDraft] = useState("");
  const [bioDraft, setBioDraft] = useState("");
  const [conversations, setConversations] = useState<ChatConversationSummary[]>(
    [],
  );
  const [active, setActive] = useState<ChatConversationSummary | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [searchQ, setSearchQ] = useState("");
  const [searchResults, setSearchResults] = useState<
    Array<Pick<UserFacesProfile, "nick" | "bio" | "fame">>
  >([]);
  const [reportReason, setReportReason] = useState<ReportReason>("spam");
  const [reportNote, setReportNote] = useState("");
  const [wsState, setWsState] = useState<"off" | "on" | "err">("off");
  const [flash, setFlash] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const activeIdRef = useRef<string | null>(null);

  const reloadMe = useCallback(async () => {
    const status = await fetchUserFacesMe();
    setMe(status);
    if (status.profile) {
      setNickDraft(status.profile.nick);
      setBioDraft(status.profile.bio);
    }
    return status;
  }, []);

  const reloadConversations = useCallback(async () => {
    const res = await fetchConversations();
    setConversations(res.conversations);
    return res.conversations;
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const status = await reloadMe();
        if (cancelled) return;
        if (status.profile) {
          await reloadConversations();
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [reloadMe, reloadConversations]);

  useEffect(() => {
    activeIdRef.current = active?.id ?? null;
  }, [active?.id]);

  useEffect(() => {
    if (!me?.profile) return;

    const socket = new WebSocket(wsUrl());
    wsRef.current = socket;

    socket.onopen = () => setWsState("on");
    socket.onerror = () => setWsState("err");
    socket.onclose = () => setWsState("off");
    socket.onmessage = (event) => {
      let payload: WsServerMessage;
      try {
        payload = JSON.parse(String(event.data)) as WsServerMessage;
      } catch {
        return;
      }
      if (payload.type === "chat.message" || payload.type === "chat.sent") {
        const msg = payload.message;
        setMessages((prev) => {
          if (activeIdRef.current !== msg.conversationId) return prev;
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
        void reloadConversations();
      }
      if (payload.type === "error") {
        setError(payload.error);
      }
    };

    return () => {
      socket.close();
      wsRef.current = null;
    };
  }, [me?.profile?.accountId, reloadConversations]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  async function onSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await upsertUserFacesProfile({ nick: nickDraft, bio: bioDraft });
      await reloadMe();
      setFlash("Profile saved");
      setTab("chats");
      await reloadConversations().catch(() => undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  async function openThread(conv: ChatConversationSummary) {
    setActive(conv);
    setError(null);
    try {
      const res = await fetchUserFacesMessages(conv.id);
      setMessages(res.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load chat");
    }
  }

  async function startChatWith(nick: string) {
    setBusy(true);
    setError(null);
    try {
      const { conversation } = await openConversation(nick);
      await reloadConversations();
      setTab("chats");
      await openThread(conversation);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open chat");
    } finally {
      setBusy(false);
    }
  }

  async function onSend(e: React.FormEvent) {
    e.preventDefault();
    if (!active || !draft.trim()) return;
    const body = draft.trim();
    setDraft("");
    setError(null);

    const socket = wsRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(
        JSON.stringify({
          type: "chat.send",
          conversationId: active.id,
          body,
        }),
      );
      return;
    }

    try {
      const { message } = await sendChatMessageHttp(active.id, body);
      setMessages((prev) =>
        prev.some((m) => m.id === message.id) ? prev : [...prev, message],
      );
      await reloadConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Send failed");
      setDraft(body);
    }
  }

  async function onSearch(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await searchUserFaces(searchQ);
      setSearchResults(res.results);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed");
    } finally {
      setBusy(false);
    }
  }

  async function onMute() {
    if (!active) return;
    try {
      await muteNick(active.peerNick);
      setFlash(`Muted @${active.peerNick}`);
      await reloadMe();
      await reloadConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Mute failed");
    }
  }

  async function onUnmute() {
    if (!active) return;
    try {
      await unmuteNick(active.peerNick);
      setFlash(`Unmuted @${active.peerNick}`);
      await reloadMe();
      const msgs = await fetchUserFacesMessages(active.id);
      setMessages(msgs.messages);
      await reloadConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unmute failed");
    }
  }

  async function onBlock() {
    if (!active) return;
    try {
      await blockNick(active.peerNick);
      setFlash(`Blocked @${active.peerNick}`);
      setActive(null);
      setMessages([]);
      await reloadMe();
      await reloadConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Block failed");
    }
  }

  async function onUnblock(nick: string) {
    try {
      await unblockNick(nick);
      setFlash(`Unblocked @${nick}`);
      await reloadMe();
      await reloadConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unblock failed");
    }
  }

  async function onReport() {
    if (!active) return;
    try {
      await reportNick({
        nick: active.peerNick,
        reason: reportReason,
        note: reportNote,
      });
      setFlash("Report submitted — thanks");
      setReportNote("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Report failed");
    }
  }

  const needsNick = me !== null && me.profile === null;

  return (
    <div
      className={styles.shell}
      data-app="userfaces"
      role="dialog"
      aria-modal="true"
    >
      <header className={styles.header}>
        <button type="button" className={styles.back} onClick={onClose}>
          ← Home
        </button>
        <div className={styles.brandBlock}>
          <p className={styles.brand}>UserFaces</p>
          <p className={styles.tagline}>
            Profiles &amp; chat · live
            {wsState === "on" ? " · connected" : ""}
          </p>
        </div>
        {me?.profile ? (
          <div className={styles.meChip} title={me.profile.bio || undefined}>
            @{me.profile.nick}
          </div>
        ) : null}
      </header>

      {needsNick ? (
        <main className={styles.main}>
          <section className={styles.claim}>
            <h2 className={styles.claimTitle}>Pick your nick</h2>
            <p className={styles.claimCopy}>
              Unique on UserFaces. Letters, numbers, underscore — 3 to 24 chars.
              No feed posts in this alpha.
            </p>
            <form className={styles.form} onSubmit={(e) => void onSaveProfile(e)}>
              <label className={styles.label}>
                Nick
                <input
                  className={styles.input}
                  value={nickDraft}
                  onChange={(e) => setNickDraft(e.target.value)}
                  autoComplete="username"
                  maxLength={24}
                  required
                />
              </label>
              <label className={styles.label}>
                Bio (optional)
                <textarea
                  className={styles.textarea}
                  value={bioDraft}
                  onChange={(e) => setBioDraft(e.target.value)}
                  maxLength={160}
                  rows={3}
                />
              </label>
              {error ? <p className={styles.error}>{error}</p> : null}
              <button type="submit" className={styles.primary} disabled={busy}>
                {busy ? "Saving…" : "Claim nick"}
              </button>
            </form>
          </section>
        </main>
      ) : (
        <>
          <nav className={styles.tabs} aria-label="UserFaces sections">
            {(
              [
                ["chats", "Chats"],
                ["find", "Find"],
                ["profile", "Profile"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={styles.tab}
                data-active={tab === id ? "true" : "false"}
                onClick={() => {
                  setTab(id);
                  setActive(null);
                }}
              >
                {label}
              </button>
            ))}
          </nav>

          <main className={styles.main}>
            {flash ? (
              <p className={styles.flash} role="status">
                {flash}
              </p>
            ) : null}
            {error ? <p className={styles.error}>{error}</p> : null}

            {tab === "profile" && me?.profile ? (
              <section className={styles.panel}>
                <form
                  className={styles.form}
                  onSubmit={(e) => void onSaveProfile(e)}
                >
                  <label className={styles.label}>
                    Nick
                    <input
                      className={styles.input}
                      value={nickDraft}
                      onChange={(e) => setNickDraft(e.target.value)}
                      maxLength={24}
                      required
                    />
                  </label>
                  <label className={styles.label}>
                    Bio
                    <textarea
                      className={styles.textarea}
                      value={bioDraft}
                      onChange={(e) => setBioDraft(e.target.value)}
                      maxLength={160}
                      rows={3}
                    />
                  </label>
                  <p className={styles.meta}>
                    Fame {me.profile.fame} · feed coming later
                  </p>
                  <button
                    type="submit"
                    className={styles.primary}
                    disabled={busy}
                  >
                    Save profile
                  </button>
                </form>

                {(me.mutedNicks.length > 0 || me.blockedNicks.length > 0) && (
                  <div className={styles.relations}>
                    {me.mutedNicks.length > 0 ? (
                      <div>
                        <h3 className={styles.subhead}>Muted</h3>
                        <ul className={styles.list}>
                          {me.mutedNicks.map((n) => (
                            <li key={n}>
                              @{n}{" "}
                              <button
                                type="button"
                                className={styles.linkish}
                                onClick={() => void unmuteNick(n).then(reloadMe)}
                              >
                                Unmute
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                    {me.blockedNicks.length > 0 ? (
                      <div>
                        <h3 className={styles.subhead}>Blocked</h3>
                        <ul className={styles.list}>
                          {me.blockedNicks.map((n) => (
                            <li key={n}>
                              @{n}{" "}
                              <button
                                type="button"
                                className={styles.linkish}
                                onClick={() => void onUnblock(n)}
                              >
                                Unblock
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                )}
              </section>
            ) : null}

            {tab === "find" ? (
              <section className={styles.panel}>
                <form
                  className={styles.searchRow}
                  onSubmit={(e) => void onSearch(e)}
                >
                  <input
                    className={styles.input}
                    placeholder="Search nick…"
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                  />
                  <button type="submit" className={styles.secondary} disabled={busy}>
                    Search
                  </button>
                </form>
                <ul className={styles.resultList}>
                  {searchResults.map((r) => (
                    <li key={r.nick} className={styles.resultItem}>
                      <div>
                        <strong>@{r.nick}</strong>
                        <p className={styles.resultBio}>
                          {r.bio || "No bio"} · fame {r.fame}
                        </p>
                      </div>
                      <button
                        type="button"
                        className={styles.secondary}
                        disabled={busy || r.nick === me?.profile?.nick}
                        onClick={() => void startChatWith(r.nick)}
                      >
                        Message
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {tab === "chats" && !active ? (
              <section className={styles.panel}>
                {conversations.length === 0 ? (
                  <p className={styles.empty}>
                    No chats yet. Find a player and say hi.
                  </p>
                ) : (
                  <ul className={styles.chatList}>
                    {conversations.map((c) => (
                      <li key={c.id}>
                        <button
                          type="button"
                          className={styles.chatRow}
                          onClick={() => void openThread(c)}
                        >
                          <span className={styles.chatNick}>
                            @{c.peerNick}
                            {c.muted ? " · muted" : ""}
                          </span>
                          <span className={styles.chatPreview}>
                            {c.lastMessage?.body ?? "No messages yet"}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ) : null}

            {tab === "chats" && active ? (
              <section className={styles.thread}>
                <div className={styles.threadHead}>
                  <button
                    type="button"
                    className={styles.linkish}
                    onClick={() => setActive(null)}
                  >
                    ← Chats
                  </button>
                  <strong>@{active.peerNick}</strong>
                  <div className={styles.threadActions}>
                    {active.muted ? (
                      <button
                        type="button"
                        className={styles.chipBtn}
                        onClick={() => void onUnmute()}
                      >
                        Unmute
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={styles.chipBtn}
                        onClick={() => void onMute()}
                      >
                        Mute
                      </button>
                    )}
                    <button
                      type="button"
                      className={styles.chipBtn}
                      onClick={() => void onBlock()}
                    >
                      Block
                    </button>
                  </div>
                </div>

                <div className={styles.bubbles}>
                  {messages.map((m) => {
                    const mine = m.senderId === me?.profile?.accountId;
                    return (
                      <div
                        key={m.id}
                        className={styles.bubble}
                        data-mine={mine ? "true" : "false"}
                      >
                        <p className={styles.bubbleBody}>{m.body}</p>
                        <span className={styles.bubbleMeta}>
                          {mine ? "You" : `@${m.senderNick}`}
                        </span>
                      </div>
                    );
                  })}
                  <div ref={bottomRef} />
                </div>

                <form
                  className={styles.composer}
                  onSubmit={(e) => void onSend(e)}
                >
                  <input
                    className={styles.input}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="Message…"
                    maxLength={500}
                  />
                  <button type="submit" className={styles.primary}>
                    Send
                  </button>
                </form>

                <div className={styles.reportBox}>
                  <h3 className={styles.subhead}>Report</h3>
                  <div className={styles.reportRow}>
                    <select
                      className={styles.select}
                      value={reportReason}
                      onChange={(e) =>
                        setReportReason(e.target.value as ReportReason)
                      }
                    >
                      {REPORT_REASONS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                    <input
                      className={styles.input}
                      placeholder="Optional note"
                      value={reportNote}
                      onChange={(e) => setReportNote(e.target.value)}
                      maxLength={500}
                    />
                    <button
                      type="button"
                      className={styles.danger}
                      onClick={() => void onReport()}
                    >
                      Report
                    </button>
                  </div>
                </div>
              </section>
            ) : null}
          </main>
        </>
      )}
    </div>
  );
}

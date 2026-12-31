import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ChatConversationSummary,
  ChatMessage,
  ProfileSearchHit,
  PublicProfileView,
  ReportReason,
  ShowcaseFeedPostView,
  UserFacesMeResponse,
  WsServerMessage,
} from "@h4ck/shared";
import {
  GAMBERO_NICK,
  REPORT_REASONS,
  USERFACES_NICK_HINT,
  USERFACES_NICK_LABEL,
  USERFACES_NICK_MAX,
  playerAvatarUrl,
  type AvatarGalleryResponse,
} from "@h4ck/shared";
import {
  rememberAvatarUrl,
  rememberAvatarUrls,
  useLiveAvatarUrl,
} from "../lib/userFacesAvatarCache";
import {
  addUserFacesFriend,
  addUserFacesTarget,
  blockNick,
  fetchConversations,
  fetchUserFacesAvatarGallery,
  fetchUserFacesFriends,
  fetchShowcaseFeed,
  fetchUserFacesMe,
  fetchUserFacesMessages,
  removeShowcaseItem,
  toggleShowcaseHeart,
  fetchUserFacesProfile,
  fetchUserFacesTargets,
  muteNick,
  openConversation,
  removeUserFacesFriend,
  removeUserFacesTarget,
  reportNick,
  searchUserFaces,
  sendChatMessageHttp,
  unblockNick,
  unmuteNick,
  upsertUserFacesProfile,
  wsUrl,
} from "../api/client";
import { ChatMessageLine } from "../components/ChatMessageLine";
import { CipherIntel } from "../components/CipherIntel";
import { PlayerName } from "../components/PlayerName";
import { BusyLabel, LoadingBlock, Skeleton, Spinner } from "../components/Loading";
import { resolveLoadPhase } from "../lib/loadState";
import { renderEntityRichText } from "../lib/richText";
import { UserFacesProfileOpener } from "../lib/userFacesNavigation";
import type { H4ckDeepLinkTarget } from "./H4CK";
import {
  messageActionDisabledReason,
  PROFILE_ACTION_ORDER,
} from "../lib/userfacesMessageAction";
import { ProfileActionButton } from "./userfaces/ProfileActionButton";
import { ShowcaseArt } from "./UserFacesShowcaseArt";
import { ShowcasePicker } from "./UserFacesShowcasePicker";
import styles from "./UserFaces.module.css";

interface Props {
  onClose: () => void;
  /** Deep-link from OS notification → open this conversation */
  initialConversationId?: string | null;
  initialPeerNick?: string | null;
  /** Deep-link from a player name click → open this public profile */
  initialProfileNick?: string | null;
  /** Open H4CK with this profile prefilled as target */
  onOpenH4ck?: (target: H4ckDeepLinkTarget) => void;
}

/** Icon-driven screens, no tabs */
type Screen =
  | "home"
  | "search"
  | "inbox"
  | "thread"
  | "profile"
  | "viewProfile"
  | "friends"
  | "targets";

function IconSearch({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="22"
      height="22"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function IconChat({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="22"
      height="22"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 6.5A3.5 3.5 0 0 1 7.5 3h9A3.5 3.5 0 0 1 20 6.5v6A3.5 3.5 0 0 1 16.5 16H10l-4.2 3.2c-.7.5-1.8 0-1.8-.9V6.5Z" />
      <path d="M8 8.5h8M8 12h5" />
    </svg>
  );
}

function IconHome({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="22"
      height="22"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V21h14V9.5" />
    </svg>
  );
}

function IconMore({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="22"
      height="22"
      aria-hidden="true"
      fill="currentColor"
    >
      <circle cx="5" cy="12" r="1.75" />
      <circle cx="12" cy="12" r="1.75" />
      <circle cx="19" cy="12" r="1.75" />
    </svg>
  );
}

function IconFriends({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="22"
      height="22"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
      <circle cx="17" cy="9" r="2.4" />
      <path d="M14.2 19c.4-2.2 1.8-3.5 3.8-3.5 1.4 0 2.5.6 3.2 1.7" />
    </svg>
  );
}

function IconTargets({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="22"
      height="22"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

function IconHack({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width="22"
      height="22"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="4" y="5" width="16" height="12" rx="2" />
      <path d="M8 21h8M12 17v4" />
      <path d="M8 9h2M14 9h2M8 13h8" />
    </svg>
  );
}

function avatarLetter(nick: string): string {
  return (nick.trim()[0] ?? "?").toUpperCase();
}

function ProfileAvatar({
  nick,
  avatarUrl,
  className,
}: {
  nick: string;
  avatarUrl?: string | null;
  className?: string;
}) {
  const src = useLiveAvatarUrl(nick, avatarUrl);
  return (
    <span className={className} aria-hidden="true">
      <img
        className={styles.avatarImg}
        src={src}
        alt=""
        width={48}
        height={48}
        loading="lazy"
        onError={(e) => {
          e.currentTarget.style.display = "none";
          const parent = e.currentTarget.parentElement;
          if (parent && !parent.dataset.fallback) {
            parent.dataset.fallback = "1";
            parent.textContent = avatarLetter(nick);
          }
        }}
      />
    </span>
  );
}

export function UserFacesApp({
  onClose,
  initialConversationId = null,
  initialPeerNick = null,
  initialProfileNick = null,
  onOpenH4ck,
}: Props) {
  const [me, setMe] = useState<UserFacesMeResponse | null>(null);
  const [feed, setFeed] = useState<ShowcaseFeedPostView[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [profileTab, setProfileTab] = useState<"data" | "photos">("photos");
  const [screen, setScreen] = useState<Screen>("home");
  const [menuOpen, setMenuOpen] = useState(false);
  const [threadMenuOpen, setThreadMenuOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [searchBusy, setSearchBusy] = useState(false);
  const [sendBusy, setSendBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [meLoading, setMeLoading] = useState(true);
  const [inboxSettled, setInboxSettled] = useState(false);
  const [inboxLoading, setInboxLoading] = useState(false);
  const [threadLoading, setThreadLoading] = useState(false);
  const [searchSettled, setSearchSettled] = useState(false);
  const [nickDraft, setNickDraft] = useState("");
  const [bioDraft, setBioDraft] = useState("");
  const [avatarDraft, setAvatarDraft] = useState<string | null>(null);
  const [avatarGallery, setAvatarGallery] =
    useState<AvatarGalleryResponse | null>(null);
  const [conversations, setConversations] = useState<ChatConversationSummary[]>(
    [],
  );
  const [active, setActive] = useState<ChatConversationSummary | null>(null);
  const deepLinkHandled = useRef(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [searchQ, setSearchQ] = useState("");
  const [searchResults, setSearchResults] = useState<ProfileSearchHit[]>([]);
  const [friends, setFriends] = useState<ProfileSearchHit[]>([]);
  const [targets, setTargets] = useState<ProfileSearchHit[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [viewedProfile, setViewedProfile] = useState<PublicProfileView | null>(
    null,
  );
  const [viewProfileLoading, setViewProfileLoading] = useState(false);
  const [reportReason, setReportReason] = useState<ReportReason>("spam");
  const [reportNote, setReportNote] = useState("");
  const [showReport, setShowReport] = useState(false);
  const [wsState, setWsState] = useState<"off" | "on" | "err">("off");
  const [flash, setFlash] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const reloadMe = useCallback(async () => {
    const status = await fetchUserFacesMe();
    setMe(status);
    if (status.profile) {
      setNickDraft(status.profile.nick);
      setBioDraft(status.profile.bio);
      setAvatarDraft(status.profile.avatarId ?? null);
      if (status.profile.avatarUrl) {
        rememberAvatarUrl(status.profile.nick, status.profile.avatarUrl);
      }
    }
    return status;
  }, []);

  const reloadFeed = useCallback(async () => {
    try {
      const next = await fetchShowcaseFeed();
      setFeed(next.posts);
    } catch {
      setFeed([]);
    }
  }, []);

  useEffect(() => {
    if (screen !== "home") return;
    void reloadFeed();
  }, [screen, reloadFeed]);

  useEffect(() => {
    if (screen !== "profile") return;
    let cancelled = false;
    void fetchUserFacesAvatarGallery()
      .then((gallery) => {
        if (!cancelled) setAvatarGallery(gallery);
      })
      .catch(() => {
        if (!cancelled) setAvatarGallery(null);
      });
    return () => {
      cancelled = true;
    };
  }, [screen]);

  const reloadConversations = useCallback(async () => {
    const res = await fetchConversations();
    setConversations(res.conversations);
    rememberAvatarUrls(
      res.conversations.map((c) => ({
        nick: c.peerNick,
        avatarUrl: c.peerAvatarUrl,
      })),
    );
    setInboxSettled(true);
    return res.conversations;
  }, []);

  const openPublicProfile = useCallback(async (nick: string) => {
    setViewProfileLoading(true);
    setError(null);
    setMenuOpen(false);
    setThreadMenuOpen(false);
    setShowReport(false);
    try {
      const { profile } = await fetchUserFacesProfile(nick);
      setViewedProfile(profile);
      if (profile.kind === "player" && profile.avatarUrl) {
        rememberAvatarUrl(profile.nick, profile.avatarUrl);
      }
      setScreen("viewProfile");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open profile");
    } finally {
      setViewProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setMeLoading(true);
    (async () => {
      try {
        const status = await reloadMe();
        if (cancelled) return;
        if (status.profile) {
          setInboxLoading(true);
          try {
            const list = await reloadConversations();
            if (cancelled || deepLinkHandled.current) return;
            if (initialProfileNick) {
              deepLinkHandled.current = true;
              await openPublicProfile(initialProfileNick);
              return;
            }
            if (initialConversationId || initialPeerNick) {
              deepLinkHandled.current = true;
              let target =
                list.find((c) => c.id === initialConversationId) ??
                list.find(
                  (c) =>
                    initialPeerNick &&
                    c.peerNick.toLowerCase() ===
                      initialPeerNick.toLowerCase(),
                ) ??
                null;
              if (!target && initialPeerNick) {
                try {
                  const opened = await openConversation(initialPeerNick);
                  target = opened.conversation;
                  await reloadConversations();
                } catch {
                  /* fall through */
                }
              }
              if (target && !cancelled) {
                setActive(target);
                setScreen("thread");
                setMessages([]);
                setThreadLoading(true);
                try {
                  const res = await fetchUserFacesMessages(target.id);
                  if (!cancelled) setMessages(res.messages);
                } catch (err) {
                  if (!cancelled) {
                    setError(
                      err instanceof Error
                        ? err.message
                        : "Failed to load chat",
                    );
                  }
                } finally {
                  if (!cancelled) setThreadLoading(false);
                }
              }
            }
          } finally {
            if (!cancelled) setInboxLoading(false);
          }
        } else {
          setInboxSettled(true);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load");
          setInboxSettled(true);
        }
      } finally {
        if (!cancelled) setMeLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    reloadMe,
    reloadConversations,
    openPublicProfile,
    initialConversationId,
    initialPeerNick,
    initialProfileNick,
  ]);

  useEffect(() => {
    activeIdRef.current = active?.id ?? null;
  }, [active?.id]);

  useEffect(() => {
    if (!me?.profile) return;

    const socket = new WebSocket(wsUrl());
    wsRef.current = socket;

    socket.onopen = () => setWsState("on");
    socket.onerror = () => setWsState("err");
    socket.onclose = (event) => {
      setWsState("off");
      if (event.code === 4001) {
        window.dispatchEvent(new Event("h4ck:session-revoked"));
      }
    };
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
      if (payload.type === "userfaces.profile") {
        rememberAvatarUrl(payload.nick, payload.avatarUrl);
        setMe((prev) => {
          if (!prev?.profile) return prev;
          if (
            prev.profile.nick.toLowerCase() !== payload.nick.toLowerCase()
          ) {
            return prev;
          }
          return {
            ...prev,
            profile: {
              ...prev.profile,
              nick: payload.nick,
              avatarId: payload.avatarId,
              avatarUrl: payload.avatarUrl,
            },
          };
        });
        setViewedProfile((prev) => {
          if (!prev || prev.kind !== "player") return prev;
          if (prev.nick.toLowerCase() !== payload.nick.toLowerCase()) {
            return prev;
          }
          return { ...prev, nick: payload.nick, avatarUrl: payload.avatarUrl };
        });
        setConversations((prev) =>
          prev.map((c) =>
            c.peerNick.toLowerCase() === payload.nick.toLowerCase()
              ? { ...c, peerNick: payload.nick, peerAvatarUrl: payload.avatarUrl }
              : c,
          ),
        );
        setActive((prev) =>
          prev && prev.peerNick.toLowerCase() === payload.nick.toLowerCase()
            ? {
                ...prev,
                peerNick: payload.nick,
                peerAvatarUrl: payload.avatarUrl,
              }
            : prev,
        );
        setSearchResults((prev) =>
          prev.map((r) =>
            r.kind === "player" &&
            r.nick.toLowerCase() === payload.nick.toLowerCase()
              ? { ...r, nick: payload.nick, avatarUrl: payload.avatarUrl }
              : r,
          ),
        );
        setFriends((prev) =>
          prev.map((r) =>
            r.kind === "player" &&
            r.nick.toLowerCase() === payload.nick.toLowerCase()
              ? { ...r, nick: payload.nick, avatarUrl: payload.avatarUrl }
              : r,
          ),
        );
        setTargets((prev) =>
          prev.map((r) =>
            r.kind === "player" &&
            r.nick.toLowerCase() === payload.nick.toLowerCase()
              ? { ...r, nick: payload.nick, avatarUrl: payload.avatarUrl }
              : r,
          ),
        );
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

  useEffect(() => {
    if (!menuOpen) return;
    function onDocClick(e: MouseEvent) {
      if (!menuRef.current?.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [menuOpen]);

  useEffect(() => {
    if (!flash) return;
    const t = window.setTimeout(() => setFlash(null), 2800);
    return () => window.clearTimeout(t);
  }, [flash]);

  function goHome() {
    setScreen("home");
    setActive(null);
    setMenuOpen(false);
    setThreadMenuOpen(false);
    setShowReport(false);
  }

  function goSearch() {
    setViewedProfile(null);
    setScreen("search");
    setActive(null);
    setMenuOpen(false);
    setThreadMenuOpen(false);
    setShowReport(false);
  }

  function goInbox() {
    setScreen("inbox");
    setActive(null);
    setMenuOpen(false);
    setThreadMenuOpen(false);
    setShowReport(false);
  }

  function goProfile() {
    setViewedProfile(null);
    setScreen("profile");
    setActive(null);
    setMenuOpen(false);
    setThreadMenuOpen(false);
    setShowReport(false);
  }


  function goMyProfile() {
    if (!me?.profile) return;
    setActive(null);
    setProfileTab("photos");
    void openPublicProfile(me.profile.nick);
  }

  function onShowcaseAdded(count: number) {
    setPickerOpen(false);
    goMyProfile();
    void reloadFeed();
    setFlash(
      count === 1
        ? "Added to your showcase"
        : `${count} items added to your showcase`,
    );
  }

  async function removeFromPhotos(showcaseId: string) {
    setRemovingId(showcaseId);
    setError(null);
    try {
      await removeShowcaseItem(showcaseId);
      setViewedProfile((prev) =>
        prev
          ? {
              ...prev,
              showcase: prev.showcase?.filter((item) => item.id !== showcaseId),
            }
          : prev,
      );
      setFlash("Back in your inventory");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove it");
    } finally {
      setRemovingId(null);
    }
  }

  async function onSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    const firstClaim = !me?.profile;
    setBusy(true);
    setError(null);
    try {
      const { profile } = await upsertUserFacesProfile({
        nick: nickDraft,
        bio: bioDraft,
        avatarId: avatarDraft,
      });
      if (profile.avatarUrl) {
        rememberAvatarUrl(profile.nick, profile.avatarUrl);
      }
      setViewedProfile((prev) => {
        if (!prev || prev.kind !== "player" || !prev.isSelf) return prev;
        return {
          ...prev,
          nick: profile.nick,
          bio: profile.bio,
          avatarUrl: profile.avatarUrl ?? prev.avatarUrl,
        };
      });
      await reloadMe();
      setFlash(firstClaim ? "Nick claimed" : "Profile saved");
      const list = await reloadConversations().catch(() => [] as ChatConversationSummary[]);
      if (firstClaim) {
        const gambero =
          list.find(
            (c) => c.peerNick.toLowerCase() === GAMBERO_NICK.toLowerCase(),
          ) ?? null;
        if (gambero) {
          await openThread(gambero);
          return;
        }
      }
      setScreen("home");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  async function openThread(conv: ChatConversationSummary) {
    setActive(conv);
    setScreen("thread");
    setThreadMenuOpen(false);
    setShowReport(false);
    setError(null);
    setMessages([]);
    setThreadLoading(true);
    try {
      const res = await fetchUserFacesMessages(conv.id);
      setMessages(res.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load chat");
    } finally {
      setThreadLoading(false);
    }
  }

  async function startChatWith(nick: string) {
    setBusy(true);
    setError(null);
    try {
      const { conversation } = await openConversation(nick);
      await reloadConversations();
      await openThread(conversation);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open chat");
    } finally {
      setBusy(false);
    }
  }

  async function messageFromProfile() {
    if (!viewedProfile?.canMessage) return;
    await startChatWith(viewedProfile.nick);
  }

  function onHackFromProfile() {
    if (!viewedProfile || viewedProfile.isSelf || !onOpenH4ck) return;
    onOpenH4ck({
      targetId: viewedProfile.id,
      targetKind: viewedProfile.kind,
      targetLabel: viewedProfile.nick,
    });
  }

  async function loadFriends() {
    setListLoading(true);
    try {
      const res = await fetchUserFacesFriends();
      setFriends(res.results);
      rememberAvatarUrls(res.results);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load friends");
    } finally {
      setListLoading(false);
    }
  }

  async function loadTargets() {
    setListLoading(true);
    try {
      const res = await fetchUserFacesTargets();
      setTargets(res.results);
      rememberAvatarUrls(res.results);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load targets");
    } finally {
      setListLoading(false);
    }
  }

  function goFriends() {
    setScreen("friends");
    setMenuOpen(false);
    void loadFriends();
  }

  function goTargets() {
    setScreen("targets");
    setMenuOpen(false);
    void loadTargets();
  }

  async function onToggleFriend() {
    if (!viewedProfile || viewedProfile.isSelf || actionBusy) return;
    setActionBusy(true);
    setError(null);
    try {
      if (viewedProfile.isFriend) {
        await removeUserFacesFriend(viewedProfile.nick);
        setViewedProfile({ ...viewedProfile, isFriend: false });
        setFlash(`Removed @${viewedProfile.nick} from friends`);
      } else {
        await addUserFacesFriend(viewedProfile.nick);
        setViewedProfile({ ...viewedProfile, isFriend: true });
        setFlash(`Added @${viewedProfile.nick} as friend`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Friend update failed");
    } finally {
      setActionBusy(false);
    }
  }

  async function onToggleAttackTarget() {
    if (!viewedProfile || viewedProfile.isSelf || actionBusy) return;
    setActionBusy(true);
    setError(null);
    try {
      if (viewedProfile.isAttackTarget) {
        await removeUserFacesTarget(viewedProfile.nick);
        setViewedProfile({ ...viewedProfile, isAttackTarget: false });
        setFlash(`Removed @${viewedProfile.nick} from targets`);
      } else {
        await addUserFacesTarget(viewedProfile.nick);
        setViewedProfile({ ...viewedProfile, isAttackTarget: true });
        setFlash(`Added @${viewedProfile.nick} to targets`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Target update failed");
    } finally {
      setActionBusy(false);
    }
  }

  async function onRemoveFriendFromList(nick: string) {
    if (actionBusy) return;
    setActionBusy(true);
    setError(null);
    try {
      await removeUserFacesFriend(nick);
      setFriends((prev) => prev.filter((f) => f.nick !== nick));
      setFlash(`Removed @${nick} from friends`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove friend");
    } finally {
      setActionBusy(false);
    }
  }

  async function onRemoveTargetFromList(nick: string) {
    if (actionBusy) return;
    setActionBusy(true);
    setError(null);
    try {
      await removeUserFacesTarget(nick);
      setTargets((prev) => prev.filter((t) => t.nick !== nick));
      setFlash(`Removed @${nick} from targets`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove target");
    } finally {
      setActionBusy(false);
    }
  }

  async function onSend(e: React.FormEvent) {
    e.preventDefault();
    if (!active || !draft.trim() || sendBusy) return;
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

    setSendBusy(true);
    try {
      const { message } = await sendChatMessageHttp(active.id, body);
      setMessages((prev) =>
        prev.some((m) => m.id === message.id) ? prev : [...prev, message],
      );
      await reloadConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Send failed");
      setDraft(body);
    } finally {
      setSendBusy(false);
    }
  }

  useEffect(() => {
    if (screen !== "search") return;
    let cancelled = false;
    const q = searchQ.trim();
    if (q.length < 1) {
      setSearchResults([]);
      setSearchSettled(false);
      setSearchBusy(false);
      return () => {
        cancelled = true;
      };
    }
    const handle = window.setTimeout(() => {
      setSearchBusy(true);
      setError(null);
      void searchUserFaces(q)
        .then((res) => {
          if (cancelled) return;
          setSearchResults(res.results);
          rememberAvatarUrls(res.results);
          setSearchSettled(true);
        })
        .catch((err) => {
          if (cancelled) return;
          setError(err instanceof Error ? err.message : "Search failed");
          setSearchResults([]);
          setSearchSettled(true);
        })
        .finally(() => {
          if (!cancelled) setSearchBusy(false);
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [screen, searchQ]);

  async function onMute() {
    if (!active || actionBusy) return;
    setActionBusy(true);
    setError(null);
    try {
      await muteNick(active.peerNick);
      setFlash(`Muted @${active.peerNick}`);
      setThreadMenuOpen(false);
      await reloadMe();
      await reloadConversations();
      setActive((prev) => (prev ? { ...prev, muted: true } : prev));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Mute failed");
    } finally {
      setActionBusy(false);
    }
  }

  async function onUnmute() {
    if (!active || actionBusy) return;
    setActionBusy(true);
    setError(null);
    try {
      await unmuteNick(active.peerNick);
      setFlash(`Unmuted @${active.peerNick}`);
      setThreadMenuOpen(false);
      await reloadMe();
      const msgs = await fetchUserFacesMessages(active.id);
      setMessages(msgs.messages);
      await reloadConversations();
      setActive((prev) => (prev ? { ...prev, muted: false } : prev));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unmute failed");
    } finally {
      setActionBusy(false);
    }
  }

  async function onBlock() {
    if (!active || actionBusy) return;
    setActionBusy(true);
    setError(null);
    try {
      await blockNick(active.peerNick);
      setFlash(`Blocked @${active.peerNick}`);
      setThreadMenuOpen(false);
      setShowReport(false);
      setActive(null);
      setMessages([]);
      setScreen("inbox");
      await reloadMe();
      await reloadConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Block failed");
    } finally {
      setActionBusy(false);
    }
  }

  async function onUnblock(nick: string) {
    if (actionBusy) return;
    setActionBusy(true);
    setError(null);
    try {
      await unblockNick(nick);
      setFlash(`Unblocked @${nick}`);
      await reloadMe();
      await reloadConversations();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unblock failed");
    } finally {
      setActionBusy(false);
    }
  }

  async function onReport() {
    if (!active || actionBusy) return;
    setActionBusy(true);
    setError(null);
    try {
      await reportNick({
        nick: active.peerNick,
        reason: reportReason,
        note: reportNote,
      });
      setFlash("Report submitted. Thanks");
      setReportNote("");
      setShowReport(false);
      setThreadMenuOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Report failed");
    } finally {
      setActionBusy(false);
    }
  }

  const needsNick = me !== null && me.profile === null;
  const nick = me?.profile?.nick ?? "";
  const inboxPhase = resolveLoadPhase({
    loading: meLoading || inboxLoading || !inboxSettled,
    error,
    settled: inboxSettled,
    isEmpty: conversations.length === 0,
  });
  const threadPhase = resolveLoadPhase({
    loading: threadLoading,
    error,
    settled: !threadLoading && active !== null,
    isEmpty: messages.length === 0,
  });
  const searchPhase = resolveLoadPhase({
    loading: searchBusy,
    error,
    settled: searchSettled,
    isEmpty: searchResults.length === 0,
  });

  return (
    <UserFacesProfileOpener openProfile={(nick) => void openPublicProfile(nick)}>
    <div
      className={styles.shell}
      data-app="userfaces"
      role="dialog"
      aria-modal="true"
    >
      <header className={styles.topBar}>
        {screen === "thread" ? (
          <button
            type="button"
            className={styles.iconBtn}
            aria-label="Back to inbox"
            onClick={goInbox}
          >
            ←
          </button>
        ) : (
          <button
            type="button"
            className={styles.iconBtn}
            aria-label="Close UserFaces"
            onClick={onClose}
          >
            ✕
          </button>
        )}

        {screen === "thread" && active ? (
          <div className={styles.threadTitle}>
            <ProfileAvatar
              nick={active.peerNick}
              avatarUrl={
                active.peerNick.toLowerCase() ===
                GAMBERO_NICK.toLowerCase()
                  ? "/avatars/npc/gambero.webp"
                  : active.peerAvatarUrl || playerAvatarUrl(active.peerNick)
              }
              className={styles.peerAvatar}
            />
            <PlayerName nick={active.peerNick} prefix="@" />
          </div>
        ) : (
          <button
            type="button"
            className={styles.wordmark}
            onClick={goHome}
            aria-label="UserFaces home"
          >
            User<span className={styles.wordmarkMark}>Faces</span>
          </button>
        )}

        <div className={styles.topActions}>
          {screen !== "thread" ? (
            <>
              <button
                type="button"
                className={styles.iconBtn}
                aria-label="Search"
                aria-pressed={screen === "search"}
                data-active={screen === "search" ? "true" : "false"}
                onClick={goSearch}
              >
                <IconSearch />
              </button>
              <button
                type="button"
                className={styles.iconBtn}
                aria-label="Messages"
                aria-pressed={screen === "inbox"}
                data-active={screen === "inbox" ? "true" : "false"}
                onClick={goInbox}
              >
                <IconChat />
                {conversations.length > 0 ? (
                  <span className={styles.badgeDot} aria-hidden="true" />
                ) : null}
              </button>
            </>
          ) : (
            <button
              type="button"
              className={styles.iconBtn}
              aria-label="Conversation options"
              aria-expanded={threadMenuOpen}
              onClick={() => {
                setThreadMenuOpen((v) => !v);
                setShowReport(false);
              }}
            >
              <IconMore />
            </button>
          )}

          {me?.profile && screen !== "thread" ? (
            <div className={styles.headerProfile}>
              <button
                type="button"
                className={styles.headerIdentity}
                onClick={goHome}
                aria-label={`@${me.profile.nick} home`}
              >
                <PlayerName
                  nick={me.profile.nick}
                  prefix="@"
                  className={styles.headerNick}
                />
                <span className={styles.headerBio}>
                  {me.profile.bio || "No bio yet"}
                </span>
              </button>
              <div className={styles.avatarWrap} ref={menuRef}>
                <button
                  type="button"
                  className={styles.avatarBtn}
                  aria-label="Profile menu"
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  aria-pressed={screen === "profile"}
                  data-active={
                    screen === "profile" || menuOpen ? "true" : "false"
                  }
                  onClick={() => setMenuOpen((v) => !v)}
                  title={`@${nick}`}
                >
                  <span className={styles.avatarRing}>
                    <ProfileAvatar
                      nick={nick}
                      avatarUrl={me.profile.avatarUrl}
                      className={styles.avatarFace}
                    />
                  </span>
                </button>
                {menuOpen ? (
                  <div className={styles.menu} role="menu">
                    <p className={styles.menuNick}>
                      <PlayerName nick={nick} prefix="@" />
                    </p>
                    <button
                      type="button"
                      role="menuitem"
                      className={styles.menuItem}
                      onClick={goMyProfile}
                    >
                      My profile
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className={styles.menuItem}
                      onClick={goProfile}
                    >
                      Edit profile
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className={styles.menuItem}
                      onClick={() => {
                        setMenuOpen(false);
                        goHome();
                      }}
                    >
                      <span className={styles.menuIconInline}>
                        <IconHome />
                      </span>
                      Home
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className={styles.menuItem}
                      onClick={() => {
                        setMenuOpen(false);
                        goInbox();
                      }}
                    >
                      Messages
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className={styles.menuItem}
                      onClick={goFriends}
                    >
                      <span className={styles.menuIconInline}>
                        <IconFriends />
                      </span>
                      Friends
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className={styles.menuItem}
                      onClick={goTargets}
                    >
                      <span className={styles.menuIconInline}>
                        <IconTargets />
                      </span>
                      Targets
                    </button>
                    <p className={styles.menuMeta}>
                      {wsState === "on" ? "Live" : "Offline"}
                    </p>
                  </div>
                ) : null}
              </div>
            </div>
          ) : null}
        </div>
      </header>

      {meLoading ? (
        <main className={styles.main}>
          <LoadingBlock label="Loading UserFaces…" />
        </main>
      ) : needsNick ? (
        <main className={styles.main}>
          <section className={styles.claim}>
            <div className={styles.claimMark} aria-hidden="true">
              UF
            </div>
            <h2 className={styles.claimTitle}>Pick your public name</h2>
            <p className={styles.claimCopy}>
              {USERFACES_NICK_HINT} Showcase posts appear on Home when someone adds an item.
            </p>
            <form className={styles.form} onSubmit={(e) => void onSaveProfile(e)}>
              <label className={styles.label}>
                {USERFACES_NICK_LABEL}
                <input
                  className={styles.input}
                  value={nickDraft}
                  onChange={(e) => setNickDraft(e.target.value)}
                  autoComplete="nickname"
                  maxLength={USERFACES_NICK_MAX}
                  required
                  disabled={busy}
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
                  disabled={busy}
                />
              </label>
              {error ? <p className={styles.error}>{error}</p> : null}
              <button type="submit" className={styles.primary} disabled={busy}>
                <BusyLabel
                  busy={busy}
                  idle="Save public name"
                  pending="Saving…"
                />
              </button>
            </form>
          </section>
        </main>
      ) : (
        <main className={styles.main}>
          {flash ? (
            <p className={styles.flash} role="status">
              {flash}
            </p>
          ) : null}
          {error ? <p className={styles.error}>{error}</p> : null}

          {screen === "home" && me?.profile ? (
            <section className={styles.home}>
              <div className={styles.composer}>
                <ProfileAvatar
                  nick={me.profile.nick}
                  avatarUrl={me.profile.avatarUrl}
                  className={styles.feedAvatar}
                />
                <button
                  type="button"
                  className={styles.composerBtn}
                  onClick={() => setPickerOpen(true)}
                >
                  Add to your showcase…
                </button>
              </div>
              {feed.length === 0 ? (
                <div className={styles.feedEmpty}>
                  <div className={styles.feedGlyph} aria-hidden="true">
                    UF
                  </div>
                  <h3 className={styles.feedTitle}>
                    Find people, chat, and open profiles.
                  </h3>
                  <p className={styles.feedCopy}>
                    Showcase posts appear here when someone adds an item.
                  </p>
                  <div className={styles.feedHints}>
                    <button
                      type="button"
                      className={styles.ghostIcon}
                      onClick={goSearch}
                      aria-label="Open search"
                    >
                      <IconSearch />
                      <span>Find people</span>
                    </button>
                    <button
                      type="button"
                      className={styles.ghostIcon}
                      onClick={goInbox}
                      aria-label="Open messages"
                    >
                      <IconChat />
                      <span>Messages</span>
                    </button>
                  </div>
                </div>
              ) : (
                <ul className={styles.feedList}>
                  {feed.map((post) => (
                    <li key={post.id} className={styles.feedPost}>
                      <button
                        type="button"
                        className={styles.feedAuthor}
                        onClick={() => void openPublicProfile(post.nick)}
                      >
                        <ProfileAvatar
                          nick={post.nick}
                          avatarUrl={post.avatarUrl}
                          className={styles.feedAvatar}
                        />
                        <span>@{post.nick}</span>
                      </button>
                      <div className={styles.feedArt}>
                        <ShowcaseArt
                          kind={post.item.kind}
                          name={post.item.name}
                          imagePath={post.item.imagePath}
                        />
                      </div>
                      <p className={styles.feedItemName}>{post.item.name}</p>
                      <button
                        type="button"
                        className={styles.heartBtn}
                        data-on={post.heartedByViewer ? "true" : "false"}
                        onClick={() =>
                          void toggleShowcaseHeart(post.id).then(reloadFeed)
                        }
                      >
                        {post.heartedByViewer ? "♥" : "♡"} {post.heartCount}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}

          {screen === "viewProfile" ? (
            <section className={styles.panel}>
              {viewProfileLoading || !viewedProfile ? (
                <LoadingBlock label="Loading profile…" />
              ) : (
                <>
                  <div className={styles.profileHero}>
                    <ProfileAvatar
                      nick={viewedProfile.nick}
                      avatarUrl={viewedProfile.avatarUrl}
                      className={styles.profileAvatar}
                    />
                    <div className={styles.profileHeroText}>
                      <h2 className={styles.panelTitle}>
                        <PlayerName nick={viewedProfile.nick} prefix="@" />
                      </h2>
                      <p className={styles.profileBio}>
                        {viewedProfile.bio || "No description yet."}
                      </p>
                      {viewedProfile.kind === "npc" ? (
                        <p className={styles.meta}>NPC profile</p>
                      ) : null}
                    </div>
                  </div>
                  {viewedProfile.kind === "player" ? (
                    <div className={styles.profileTabs} role="tablist">
                      <button
                        type="button"
                        role="tab"
                        className={styles.profileTab}
                        data-active={profileTab === "data" ? "true" : "false"}
                        onClick={() => setProfileTab("data")}
                      >
                        Data
                      </button>
                      <button
                        type="button"
                        role="tab"
                        className={styles.profileTab}
                        data-active={profileTab === "photos" ? "true" : "false"}
                        onClick={() => setProfileTab("photos")}
                      >
                        Photos
                      </button>
                    </div>
                  ) : null}
                  {viewedProfile.kind !== "player" || profileTab === "data" ? (
                    <CipherIntel
                      unlocked={viewedProfile.intel.unlocked}
                      values={viewedProfile.intel.values}
                      snappedAt={viewedProfile.intel.snappedAt}
                    />
                  ) : (
                    <div>
                      {viewedProfile.isSelf ? (
                        <button
                          type="button"
                          className={`${styles.primary} ${styles.addShowcase}`}
                          onClick={() => setPickerOpen(true)}
                        >
                          + Add to showcase
                        </button>
                      ) : null}
                      {(viewedProfile.showcase ?? []).length === 0 ? (
                        <p className={styles.photosEmpty}>
                          {viewedProfile.isSelf
                            ? "No photos yet. Show off data, cards and other things you own."
                            : "No photos yet."}
                        </p>
                      ) : (
                        <div className={styles.photoGrid}>
                          {(viewedProfile.showcase ?? []).map((item) => (
                            <figure key={item.id} className={styles.photoCard}>
                              <ShowcaseArt
                                kind={item.kind}
                                name={item.name}
                                imagePath={item.imagePath}
                              />
                              <figcaption>{item.name}</figcaption>
                              {viewedProfile.isSelf ? (
                                <button
                                  type="button"
                                  className={styles.secondary}
                                  aria-label={`Remove ${item.name}`}
                                  disabled={removingId !== null}
                                  onClick={() => void removeFromPhotos(item.id)}
                                >
                                  {removingId === item.id
                                    ? "Removing…"
                                    : "Remove"}
                                </button>
                              ) : null}
                            </figure>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  <div className={styles.profileActions}>
                    {viewedProfile.isSelf ? (
                      <div className={styles.profileActionsExtras}>
                        <button
                          type="button"
                          className={styles.secondary}
                          onClick={goProfile}
                        >
                          Edit profile
                        </button>
                        <button
                          type="button"
                          className={styles.linkish}
                          onClick={goSearch}
                        >
                          Back to search
                        </button>
                      </div>
                    ) : (
                      <>
                        {PROFILE_ACTION_ORDER.map((action) => {
                          if (action === "targets") {
                            return (
                              <ProfileActionButton
                                key={action}
                                label={
                                  viewedProfile.isAttackTarget
                                    ? "Targets"
                                    : "Add to targets"
                                }
                                icon={<IconTargets />}
                                active={viewedProfile.isAttackTarget}
                                busy={actionBusy}
                                busyLabel="Saving…"
                                title={
                                  viewedProfile.isAttackTarget
                                    ? "Remove from targets"
                                    : "Add to targets"
                                }
                                onClick={() => void onToggleAttackTarget()}
                              />
                            );
                          }
                          if (action === "friends") {
                            return (
                              <ProfileActionButton
                                key={action}
                                label={
                                  viewedProfile.isFriend
                                    ? "Friends"
                                    : "Add to friends"
                                }
                                icon={<IconFriends />}
                                active={viewedProfile.isFriend}
                                busy={actionBusy}
                                busyLabel="Saving…"
                                title={
                                  viewedProfile.isFriend
                                    ? "Remove from friends"
                                    : "Add to friends"
                                }
                                onClick={() => void onToggleFriend()}
                              />
                            );
                          }
                          if (action === "message") {
                            const disabledReason = messageActionDisabledReason({
                              isSelf: viewedProfile.isSelf,
                              canMessage: viewedProfile.canMessage,
                              kind: viewedProfile.kind,
                            });
                            return (
                              <ProfileActionButton
                                key={action}
                                label="Message"
                                icon={<IconChat />}
                                disabled={busy || Boolean(disabledReason)}
                                busy={busy}
                                busyLabel="Opening…"
                                title={
                                  disabledReason ??
                                  `Message @${viewedProfile.nick}`
                                }
                                aria-label={`Message @${viewedProfile.nick}`}
                                onClick={() => void messageFromProfile()}
                              />
                            );
                          }
                          return (
                            <ProfileActionButton
                              key={action}
                              label="Hack"
                              icon={<IconHack />}
                              disabled={!onOpenH4ck}
                              title={
                                onOpenH4ck
                                  ? "Open H4CK with this target"
                                  : "H4CK is not available right now."
                              }
                              onClick={() => onHackFromProfile()}
                            />
                          );
                        })}
                        <div className={styles.profileActionsExtras}>
                          <button
                            type="button"
                            className={styles.linkish}
                            onClick={goSearch}
                          >
                            Back to search
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </>
              )}
            </section>
          ) : null}

          {screen === "profile" && me?.profile ? (
            <section className={styles.panel}>
              <h2 className={styles.panelTitle}>Edit profile</h2>
              <div className={styles.profileHero}>
                <ProfileAvatar
                  nick={me.profile.nick}
                  avatarUrl={
                    avatarDraft
                      ? avatarGallery?.series
                          .flatMap((s) => s.avatars)
                          .find((a) => a.id === avatarDraft)?.url ??
                        me.profile.avatarUrl
                      : me.profile.avatarUrl
                  }
                  className={styles.profileAvatar}
                />
                <p className={styles.meta}>
                  Pick a free gallery portrait. No uploads.
                </p>
              </div>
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
                  Description
                  <textarea
                    className={styles.textarea}
                    value={bioDraft}
                    onChange={(e) => setBioDraft(e.target.value)}
                    maxLength={160}
                    rows={3}
                  />
                </label>
                <div className={styles.avatarGallery}>
                  <h3 className={styles.subhead}>Avatar gallery</h3>
                  {avatarGallery ? (
                    avatarGallery.series.map((serie) => (
                      <div key={serie.id} className={styles.avatarSerie}>
                        <p className={styles.avatarSerieLabel}>{serie.label}</p>
                        <div
                          className={styles.avatarGrid}
                          role="listbox"
                          aria-label={`${serie.label} avatars`}
                        >
                          {serie.avatars.map((avatar) => {
                            const selected = avatarDraft === avatar.id;
                            return (
                              <button
                                key={avatar.id}
                                type="button"
                                role="option"
                                aria-selected={selected}
                                className={styles.avatarPick}
                                data-selected={selected ? "true" : undefined}
                                onClick={() => setAvatarDraft(avatar.id)}
                              >
                                <img
                                  src={avatar.url}
                                  alt=""
                                  width={56}
                                  height={56}
                                  loading="lazy"
                                />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className={styles.meta}>Loading gallery…</p>
                  )}
                </div>
                <button
                  type="submit"
                  className={styles.primary}
                  disabled={busy}
                >
                  <BusyLabel busy={busy} idle="Save profile" pending="Saving…" />
                </button>
              </form>
              <button
                type="button"
                className={styles.secondary}
                disabled={viewProfileLoading}
                onClick={() => void openPublicProfile(me.profile!.nick)}
              >
                View public profile
              </button>

              {(me.mutedNicks.length > 0 || me.blockedNicks.length > 0) && (
                <div className={styles.relations}>
                  {me.mutedNicks.length > 0 ? (
                    <div>
                      <h3 className={styles.subhead}>Muted</h3>
                      <ul className={styles.list}>
                        {me.mutedNicks.map((n) => (
                          <li key={n} className={styles.relationRow}>
                            <span>
                              <PlayerName nick={n} prefix="@" />
                            </span>
                            <button
                              type="button"
                              className={styles.linkish}
                              disabled={actionBusy}
                              onClick={() =>
                                void unmuteNick(n).then(reloadMe)
                              }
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
                          <li key={n} className={styles.relationRow}>
                            <span>
                              <PlayerName nick={n} prefix="@" />
                            </span>
                            <button
                              type="button"
                              className={styles.linkish}
                              disabled={actionBusy}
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

          {screen === "friends" ? (
            <section className={styles.panel}>
              <h2 className={styles.panelTitle}>Friends</h2>
              <p className={styles.meta}>
                One-way list. Add or remove from a profile. Only you see this.
              </p>
              {listLoading ? <Skeleton lines={3} tone="row" /> : null}
              {!listLoading && friends.length === 0 ? (
                <p className={styles.empty}>No friends yet.</p>
              ) : null}
              {!listLoading && friends.length > 0 ? (
                <ul className={styles.resultList}>
                  {friends.map((r) => (
                    <li key={`friend:${r.kind}:${r.id}`} className={styles.resultItem}>
                      <button
                        type="button"
                        className={styles.resultProfileBtn}
                        onClick={() => void openPublicProfile(r.nick)}
                        disabled={viewProfileLoading}
                      >
                        <ProfileAvatar
                          nick={r.nick}
                          avatarUrl={r.avatarUrl}
                          className={styles.listAvatar}
                        />
                        <div className={styles.resultText}>
                          <PlayerName nick={r.nick} prefix="@" />
                          <p className={styles.resultBio}>
                            {r.bio || "No bio"}
                            {r.kind === "npc" ? " · NPC" : ""}
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        className={styles.secondary}
                        disabled={actionBusy}
                        onClick={() => void onRemoveFriendFromList(r.nick)}
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          ) : null}

          {screen === "targets" ? (
            <section className={styles.panel}>
              <h2 className={styles.panelTitle}>Targets</h2>
              <p className={styles.meta}>
                Private attack list. Only you can see it. Add or remove from a
                profile.
              </p>
              {listLoading ? <Skeleton lines={3} tone="row" /> : null}
              {!listLoading && targets.length === 0 ? (
                <p className={styles.empty}>No targets yet.</p>
              ) : null}
              {!listLoading && targets.length > 0 ? (
                <ul className={styles.resultList}>
                  {targets.map((r) => (
                    <li
                      key={`target:${r.kind}:${r.id}`}
                      className={styles.resultItem}
                    >
                      <button
                        type="button"
                        className={styles.resultProfileBtn}
                        onClick={() => void openPublicProfile(r.nick)}
                        disabled={viewProfileLoading}
                      >
                        <ProfileAvatar
                          nick={r.nick}
                          avatarUrl={r.avatarUrl}
                          className={styles.listAvatar}
                        />
                        <div className={styles.resultText}>
                          <PlayerName nick={r.nick} prefix="@" />
                          <p className={styles.resultBio}>
                            {r.bio || "No bio"}
                            {r.kind === "npc" ? " · NPC" : ""}
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        className={styles.secondary}
                        disabled={actionBusy}
                        onClick={() => void onRemoveTargetFromList(r.nick)}
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          ) : null}

          {screen === "search" ? (
            <section className={styles.panel}>
              <h2 className={styles.panelTitle}>Search</h2>
              <div className={styles.searchRow}>
                <div className={styles.searchField}>
                  <IconSearch className={styles.searchGlyph} />
                  <input
                    className={styles.searchInput}
                    placeholder="Part of a nick"
                    value={searchQ}
                    onChange={(e) => {
                      setSearchQ(e.target.value);
                      setSearchSettled(false);
                    }}
                    aria-label="Search nick"
                  />
                </div>
                {searchBusy ? (
                  <span className={styles.secondary} aria-busy="true">
                    <BusyLabel busy idle="Go" pending="Searching" />
                  </span>
                ) : null}
              </div>
              {searchPhase === "loading" ? (
                <Skeleton lines={3} tone="row" />
              ) : null}
              {searchPhase === "ready" ? (
                <ul className={styles.resultList}>
                  {searchResults.map((r) => (
                    <li key={`${r.kind}:${r.id}`} className={styles.resultItem}>
                      <button
                        type="button"
                        className={styles.resultProfileBtn}
                        onClick={() => void openPublicProfile(r.nick)}
                        disabled={viewProfileLoading}
                      >
                        <ProfileAvatar
                          nick={r.nick}
                          avatarUrl={r.avatarUrl}
                          className={styles.listAvatar}
                        />
                        <div className={styles.resultText}>
                          <PlayerName nick={r.nick} prefix="@" />
                          <p className={styles.resultBio}>
                            {r.bio || "No bio"}
                            {r.kind === "npc" ? " · NPC" : ""}
                          </p>
                        </div>
                      </button>
                      {r.kind === "player" ||
                      r.nick.toLowerCase() ===
                        GAMBERO_NICK.toLowerCase() ? (
                        <button
                          type="button"
                          className={styles.secondary}
                          disabled={
                            busy || r.nick === me?.profile?.nick
                          }
                          aria-busy={busy}
                          onClick={() => void startChatWith(r.nick)}
                        >
                          <BusyLabel
                            busy={busy}
                            idle="Message"
                            pending="Opening…"
                          />
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
              {searchPhase === "empty" ? (
                <p className={styles.empty}>No people matched that nick.</p>
              ) : null}
              {searchPhase === "idle" ? (
                <p className={styles.empty}>Find people by nick.</p>
              ) : null}
            </section>
          ) : null}

          {screen === "inbox" ? (
            <section className={styles.panel}>
              <h2 className={styles.panelTitle}>Messages</h2>
              {inboxPhase === "loading" || inboxPhase === "idle" ? (
                <Skeleton
                  lines={4}
                  tone="row"
                  widths={["100%", "100%", "92%", "88%"]}
                />
              ) : null}
              {inboxPhase === "empty" ? (
                <p className={styles.empty}>
                  No messages yet. Someone strange might ping you soon.
                </p>
              ) : null}
              {inboxPhase === "ready" ? (
                <ul className={styles.chatList}>
                  {conversations.map((c) => {
                    const isGambero =
                      c.peerNick.toLowerCase() === GAMBERO_NICK.toLowerCase();
                    return (
                      <li key={c.id}>
                        <button
                          type="button"
                          className={`${styles.chatRow}${isGambero ? ` ${styles.chatRowGambero}` : ""}`}
                          onClick={() => void openThread(c)}
                        >
                          <ProfileAvatar
                            nick={c.peerNick}
                            avatarUrl={
                              isGambero
                                ? "/avatars/npc/gambero.webp"
                                : c.peerAvatarUrl || playerAvatarUrl(c.peerNick)
                            }
                            className={`${styles.listAvatar}${isGambero ? ` ${styles.listAvatarGambero}` : ""}`}
                          />
                          <span className={styles.chatText}>
                            <span className={styles.chatNick}>
                              <PlayerName nick={c.peerNick} prefix="@" />
                              {c.muted ? " · muted" : ""}
                            </span>
                            <span className={styles.chatPreview}>
                              {c.lastMessage?.body
                                ? renderEntityRichText(c.lastMessage.body)
                                : "No messages yet"}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : null}
            </section>
          ) : null}

          {screen === "thread" && active ? (
            <section className={styles.thread}>
              {threadMenuOpen ? (
                <div className={styles.threadMenu} role="menu">
                  {active.peerNick.toLowerCase() !==
                  GAMBERO_NICK.toLowerCase() ? (
                    <>
                      {active.muted ? (
                        <button
                          type="button"
                          role="menuitem"
                          className={styles.menuItem}
                          disabled={actionBusy}
                          onClick={() => void onUnmute()}
                        >
                          <BusyLabel
                            busy={actionBusy}
                            idle="Unmute"
                            pending="Working…"
                          />
                        </button>
                      ) : (
                        <button
                          type="button"
                          role="menuitem"
                          className={styles.menuItem}
                          disabled={actionBusy}
                          onClick={() => void onMute()}
                        >
                          <BusyLabel
                            busy={actionBusy}
                            idle="Mute"
                            pending="Working…"
                          />
                        </button>
                      )}
                      <button
                        type="button"
                        role="menuitem"
                        className={styles.menuItem}
                        disabled={actionBusy}
                        onClick={() => void onBlock()}
                      >
                        <BusyLabel
                          busy={actionBusy}
                          idle="Block"
                          pending="Working…"
                        />
                      </button>
                    </>
                  ) : (
                    <p className={styles.menuHint}>
                      Mute and block do not work on Gambero.
                    </p>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.menuItemDanger}
                    disabled={actionBusy}
                    onClick={() => {
                      setShowReport(true);
                      setThreadMenuOpen(false);
                    }}
                  >
                    Report…
                  </button>
                </div>
              ) : null}

              <div className={styles.bubbles}>
                {threadPhase === "loading" || threadPhase === "idle" ? (
                  <Skeleton
                    lines={4}
                    tone="bubble"
                    widths={["58%", "72%", "48%", "64%"]}
                  />
                ) : null}
                {threadPhase === "empty" ? (
                  <p className={styles.empty}>No messages yet. Say hi.</p>
                ) : null}
                {threadPhase === "ready"
                  ? messages.map((m) => {
                      const mine = m.senderId === me?.profile?.accountId;
                      const isGambero =
                        m.senderNick.toLowerCase() ===
                        GAMBERO_NICK.toLowerCase();
                      const avatarUrl = mine
                        ? me?.profile?.avatarUrl ||
                          playerAvatarUrl(m.senderNick)
                        : isGambero
                          ? "/avatars/npc/gambero.webp"
                          : playerAvatarUrl(m.senderNick);
                      return (
                        <ChatMessageLine
                          key={m.id}
                          nick={m.senderNick}
                          avatarUrl={avatarUrl}
                          createdAt={m.createdAt}
                          tone="direct"
                          namePrefix={mine ? "" : "@"}
                          nameLabel={mine ? "You" : undefined}
                        >
                          {renderEntityRichText(m.body)}
                        </ChatMessageLine>
                      );
                    })
                  : null}
                <div ref={bottomRef} />
              </div>

              <form
                className={styles.composer}
                onSubmit={(e) => void onSend(e)}
              >
                <input
                  className={styles.composerInput}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Message…"
                  maxLength={500}
                  disabled={sendBusy || threadLoading}
                />
                <button
                  type="submit"
                  className={styles.sendLink}
                  disabled={!draft.trim() || sendBusy || threadLoading}
                  aria-busy={sendBusy}
                >
                  {sendBusy ? <Spinner size={14} label="Sending" /> : "Send"}
                </button>
              </form>

              {showReport ? (
                <div className={styles.reportBox}>
                  <h3 className={styles.subhead}>
                    Report <PlayerName nick={active.peerNick} prefix="@" />
                  </h3>
                  <div className={styles.reportRow}>
                    <select
                      className={styles.select}
                      value={reportReason}
                      onChange={(e) =>
                        setReportReason(e.target.value as ReportReason)
                      }
                      disabled={actionBusy}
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
                      disabled={actionBusy}
                    />
                    <button
                      type="button"
                      className={styles.danger}
                      disabled={actionBusy}
                      onClick={() => void onReport()}
                    >
                      <BusyLabel
                        busy={actionBusy}
                        idle="Submit report"
                        pending="Sending…"
                      />
                    </button>
                    <button
                      type="button"
                      className={styles.linkish}
                      disabled={actionBusy}
                      onClick={() => setShowReport(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : null}
            </section>
          ) : null}
        </main>
      )}

      {pickerOpen ? (
        <ShowcasePicker
          onClose={() => setPickerOpen(false)}
          onAdded={onShowcaseAdded}
        />
      ) : null}
    </div>
    </UserFacesProfileOpener>
  );
}

import { useCallback, useEffect, useState } from "react";
import {
  ADMIN_DELETE_CONFIRM_PHRASE,
  ADMIN_MUTE_PRESET_HOURS,
  ADMIN_PLAYER_SORT_KEYS,
  ADMIN_SERVER_AXIS_MAX_LEVEL,
  OS_APPS,
  PLAYER_BOT_NICK_SUFFIX,
  SERVER_AXIS_LABELS,
  STORE_CATALOG,
  adminServerLevelsError,
  type AdminInviteCodeListItem,
  type AdminPlayerDetail,
  type AdminPlayerListItem,
  type AdminPlayerServerLevels,
  type AdminPlayerSortKey,
  type AdminPlayerSortOrder,
  type AdminGameStats,
  type AdminReportListItem,
  type AdminReportStatus,
  type AdminSetServerLevelsRequest,
  type ServerAxisId,
  type StoreCatalogId,
} from "@h4ck/shared";
import {
  adminAdjustMoney,
  adminBlockFromReport,
  adminBlockPlayer,
  adminCreateInvite,
  adminDeletePlayer,
  adminFetchInvites,
  adminFetchPlayer,
  adminFetchPlayers,
  adminFetchReports,
  adminFetchStatus,
  adminIgnoreReport,
  adminMuteFromReport,
  adminMutePlayer,
  adminRenamePlayer,
  adminRevokeInvite,
  adminSetPlayerBotEnabled,
  adminSetServerLevels,
  adminStockGrant,
  adminStockRevoke,
  adminSyndicateDissolve,
  adminSyndicateKick,
  adminSyndicateMute,
  adminSyndicatePurgeChat,
  adminUnblockPlayer,
  adminUnmutePlayer,
  adminUnlockApp,
  adminWarnFromReport,
} from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { PlayerName } from "../components/PlayerName";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./Admin.module.css";

interface Props {
  onClose: () => void;
  /** Logged-in admin account; used to refuse closing yourself in the UI. */
  selfAccountId: string;
}

function formatMoney(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return iso;
  return d.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

const PAGE_SIZE = 25;

const SORT_LABELS: Record<AdminPlayerSortKey, string> = {
  createdAt: "Registered",
  money: "Money",
  netWorth: "Net worth",
  nick: "Name",
  lastAccessAt: "Last access",
  reportCount: "Reports",
  playerLevel: "Player level",
};

function serverLevelsLine(levels: AdminPlayerServerLevels): string {
  const axes = [
    `${SERVER_AXIS_LABELS.memory} ${levels.memoryLevel}`,
    `${SERVER_AXIS_LABELS.power} ${levels.powerLevel}`,
    `${SERVER_AXIS_LABELS.speed} ${levels.speedLevel}`,
    `${SERVER_AXIS_LABELS.security} ${levels.securityLevel}`,
    `${SERVER_AXIS_LABELS.loot} ${levels.lootLevel}`,
  ].join(" · ");
  return levels.hasServer ? `Server on · ${axes}` : `No server · ${axes}`;
}

const SERVER_LEVEL_FIELDS: {
  axis: ServerAxisId;
  key: keyof AdminSetServerLevelsRequest;
}[] = [
  { axis: "memory", key: "memoryLevel" },
  { axis: "power", key: "powerLevel" },
  { axis: "speed", key: "speedLevel" },
  { axis: "security", key: "securityLevel" },
  { axis: "loot", key: "lootLevel" },
];

type ServerLevelDraft = Record<keyof AdminSetServerLevelsRequest, string>;

function serverLevelDraftFrom(levels: AdminPlayerServerLevels): ServerLevelDraft {
  return {
    memoryLevel: String(levels.memoryLevel),
    powerLevel: String(levels.powerLevel),
    speedLevel: String(levels.speedLevel),
    securityLevel: String(levels.securityLevel),
    lootLevel: String(levels.lootLevel),
  };
}

function botNickWithoutSuffix(nick: string | null): string | null {
  if (!nick) return null;
  const lower = nick.toLowerCase();
  if (!lower.endsWith(PLAYER_BOT_NICK_SUFFIX)) return null;
  return nick.slice(0, -PLAYER_BOT_NICK_SUFFIX.length);
}

function statusBits(player: {
  blocked: boolean;
  muted: boolean;
  isAdmin: boolean;
  figaHasSuspectRuns: boolean;
  anonymizedAt?: string | null;
  isBot?: boolean;
  botEnabled?: boolean | null;
}): string {
  const bits: string[] = [];
  if (player.anonymizedAt) bits.push("closed");
  if (player.blocked) bits.push("blocked");
  if (player.muted) bits.push("muted");
  if (player.isAdmin) bits.push("admin");
  if (player.isBot) {
    bits.push(player.botEnabled === false ? "bot off" : "bot");
  }
  if (player.figaHasSuspectRuns) bits.push("F.I.G.A. suspect");
  return bits.length ? bits.join(" · ") : "active";
}

function figaAuditKindLabel(kind: string): string {
  if (kind === "suspect_timing") return "Suspect timing";
  if (kind === "impossible_timing") return "Impossible timing";
  if (kind === "replay_timeout") return "Simulation timeout";
  return kind;
}

function StatsPanel({ stats }: { stats: AdminGameStats }) {
  return (
    <section className={styles.stats} aria-label="Game statistics">
      <h2 className={styles.sectionTitle}>Game overview</h2>
      <dl className={styles.statGrid}>
        <div>
          <dt>Players</dt>
          <dd>{formatMoney(stats.playerCount)}</dd>
        </div>
        <div>
          <dt>Money in circulation</dt>
          <dd>{formatMoney(stats.moneyInCirculation)}</dd>
        </div>
        <div>
          <dt>Blocked accounts</dt>
          <dd>{formatMoney(stats.blockedCount)}</dd>
        </div>
        <div>
          <dt>Admins</dt>
          <dd>{formatMoney(stats.adminCount)}</dd>
        </div>
        <div>
          <dt>Active sessions</dt>
          <dd>{formatMoney(stats.activeSessionCount)}</dd>
        </div>
        <div>
          <dt>App installs</dt>
          <dd>{formatMoney(stats.installedAppRows)}</dd>
        </div>
        <div>
          <dt>Pending reports</dt>
          <dd>{formatMoney(stats.pendingReportCount)}</dd>
        </div>
      </dl>
    </section>
  );
}

function muteHoursLabel(hours: number): string {
  if (hours === 1) return "1 hour";
  if (hours === 24) return "24 hours";
  if (hours === 168) return "7 days";
  if (hours === 720) return "30 days";
  return `${hours} hours`;
}

function reportSourceLabel(source: string): string {
  if (source === "direct_message") return "Direct message";
  if (source === "syndicate_chat") return "Syndicate chat";
  return "UserFaces";
}

function reportStatusLabel(status: string): string {
  if (status === "pending") return "Pending";
  if (status === "ignored") return "Ignored";
  if (status === "warned") return "Warned";
  if (status === "muted") return "Muted";
  if (status === "blocked") return "Blocked";
  return status;
}

export function AdminApp({ onClose, selfAccountId }: Props) {
  const [stats, setStats] = useState<AdminGameStats | null>(null);
  const [query, setQuery] = useState("");
  const [players, setPlayers] = useState<AdminPlayerListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [listOffset, setListOffset] = useState(0);
  const [sort, setSort] = useState<AdminPlayerSortKey>("createdAt");
  const [order, setOrder] = useState<AdminPlayerSortOrder>("desc");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminPlayerDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moneyAmount, setMoneyAmount] = useState("1000");
  const [moneyMemo, setMoneyMemo] = useState("");
  const [unlockAppId, setUnlockAppId] = useState<StoreCatalogId | "">("");
  const [cardMuteHours, setCardMuteHours] = useState<number>(24);
  const [cardMuteReason, setCardMuteReason] = useState("");
  const [stockListingId, setStockListingId] = useState("");
  const [stockQty, setStockQty] = useState("10");
  const [stockReason, setStockReason] = useState("");
  const [deleteIdentity, setDeleteIdentity] = useState("");
  const [deletePhrase, setDeletePhrase] = useState("");
  const [renameNick, setRenameNick] = useState("");
  const [serverLevelDraft, setServerLevelDraft] = useState<ServerLevelDraft>({
    memoryLevel: "0",
    powerLevel: "0",
    speedLevel: "0",
    securityLevel: "0",
    lootLevel: "0",
  });
  const [invites, setInvites] = useState<AdminInviteCodeListItem[]>([]);
  const [freshInviteCode, setFreshInviteCode] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [reports, setReports] = useState<AdminReportListItem[]>([]);
  const [reportTotal, setReportTotal] = useState(0);
  const [reportFilter, setReportFilter] = useState<AdminReportStatus | "all">(
    "pending",
  );
  const [muteHours, setMuteHours] = useState<number>(24);
  const [moderationNote, setModerationNote] = useState("");

  const reloadList = useCallback(
    async (
      q: string,
      nextSort: AdminPlayerSortKey,
      nextOrder: AdminPlayerSortOrder,
      nextOffset: number,
    ) => {
      const result = await adminFetchPlayers(q, {
        limit: PAGE_SIZE,
        offset: nextOffset,
        sort: nextSort,
        order: nextOrder,
      });
      setPlayers(result.players);
      setTotal(result.total);
      setListOffset(result.offset);
      setSort(result.sort);
      setOrder(result.order);
    },
    [],
  );

  const reloadDetail = useCallback(async (accountId: string) => {
    const next = await adminFetchPlayer(accountId);
    setDetail(next);
    setRenameNick(next.nick ?? "");
    setServerLevelDraft(serverLevelDraftFrom(next.serverLevels));
    if (next.unlockableApps[0]) {
      setUnlockAppId(next.unlockableApps[0]);
    } else {
      setUnlockAppId("");
    }
    const firstListing =
      next.stockHoldings[0]?.listingId ?? next.listedCompanies[0]?.listingId ?? "";
    setStockListingId(firstListing);
  }, []);

  const reloadInvites = useCallback(async () => {
    const result = await adminFetchInvites();
    setInvites(result.invites);
  }, []);

  const reloadReports = useCallback(async (status: AdminReportStatus | "all") => {
    const result = await adminFetchReports(status);
    setReports(result.reports);
    setReportTotal(result.total);
  }, []);

  const bootstrap = useCallback(async () => {
    const status = await adminFetchStatus();
    setStats(status.stats);
    await reloadList("", "createdAt", "desc", 0);
    await reloadInvites();
    await reloadReports("pending");
  }, [reloadList, reloadInvites, reloadReports]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    bootstrap()
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to open Admin");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bootstrap]);

  async function onSearch(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await reloadList(query, sort, order, 0);
      setSelectedId(null);
      setDetail(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed");
    } finally {
      setBusy(false);
    }
  }

  async function onSortChange(next: AdminPlayerSortKey) {
    setBusy(true);
    setError(null);
    try {
      await reloadList(query, next, order, 0);
      setSelectedId(null);
      setDetail(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sort failed");
    } finally {
      setBusy(false);
    }
  }

  async function onOrderToggle() {
    const next: AdminPlayerSortOrder = order === "desc" ? "asc" : "desc";
    setBusy(true);
    setError(null);
    try {
      await reloadList(query, sort, next, 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sort failed");
    } finally {
      setBusy(false);
    }
  }

  async function onPage(delta: -1 | 1) {
    const nextOffset = Math.max(0, listOffset + delta * PAGE_SIZE);
    if (nextOffset === listOffset) return;
    if (nextOffset >= total && total > 0) return;
    setBusy(true);
    setError(null);
    try {
      await reloadList(query, sort, order, nextOffset);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Page failed");
    } finally {
      setBusy(false);
    }
  }

  async function onSelectPlayer(accountId: string) {
    setSelectedId(accountId);
    setBusy(true);
    setError(null);
    setDeleteIdentity("");
    setDeletePhrase("");
    try {
      await reloadDetail(accountId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load player");
      setDetail(null);
    } finally {
      setBusy(false);
    }
  }

  async function onAdjustMoney(sign: 1 | -1) {
    if (!detail) return;
    const raw = Number(moneyAmount);
    if (!Number.isInteger(raw) || raw <= 0) {
      setError("Enter a whole number greater than zero");
      return;
    }
    if (!moneyMemo.trim()) {
      setError("A reason is required for money changes");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await adminAdjustMoney(detail.accountId, {
        amount: sign * raw,
        memo: moneyMemo.trim(),
      });
      setMoneyMemo("");
      await reloadDetail(detail.accountId);
      const status = await adminFetchStatus();
      setStats(status.stats);
      await reloadList(query, sort, order, listOffset);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Money change failed");
    } finally {
      setBusy(false);
    }
  }

  async function onSaveServerLevels() {
    if (!detail) return;
    const levels = {} as AdminSetServerLevelsRequest;
    for (const { key } of SERVER_LEVEL_FIELDS) {
      const raw = serverLevelDraft[key].trim();
      levels[key] = /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
    }
    const invalid = adminServerLevelsError(levels);
    if (invalid) {
      setError(invalid);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await adminSetServerLevels(detail.accountId, levels);
      await reloadDetail(detail.accountId);
      await reloadList(query, sort, order, listOffset);
    } catch (err) {
      setError(err instanceof Error ? err.message : "ServerHub update failed");
    } finally {
      setBusy(false);
    }
  }

  async function onCardRename(nickOverride?: string) {
    if (!detail) return;
    const nick = (nickOverride ?? renameNick).trim();
    if (!nick) {
      setError("A public name is required");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await adminRenamePlayer(detail.accountId, { nick });
      await reloadDetail(detail.accountId);
      await reloadList(query, sort, order, listOffset);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rename failed");
    } finally {
      setBusy(false);
    }
  }

  async function onBotEnabledToggle() {
    if (!detail?.isBot) return;
    setBusy(true);
    setError(null);
    try {
      await adminSetPlayerBotEnabled(detail.accountId, detail.botEnabled === false);
      await reloadDetail(detail.accountId);
      await reloadList(query, sort, order, listOffset);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bot update failed");
    } finally {
      setBusy(false);
    }
  }

  async function onCardMute() {
    if (!detail) return;
    if (!cardMuteReason.trim()) {
      setError("A reason is required to mute");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await adminMutePlayer(detail.accountId, {
        hours: cardMuteHours,
        reason: cardMuteReason.trim(),
      });
      setCardMuteReason("");
      await reloadDetail(detail.accountId);
      await reloadList(query, sort, order, listOffset);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Mute failed");
    } finally {
      setBusy(false);
    }
  }

  async function onCardUnmute() {
    if (!detail) return;
    if (!cardMuteReason.trim()) {
      setError("A reason is required to unmute");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await adminUnmutePlayer(detail.accountId, {
        reason: cardMuteReason.trim(),
      });
      setCardMuteReason("");
      await reloadDetail(detail.accountId);
      await reloadList(query, sort, order, listOffset);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unmute failed");
    } finally {
      setBusy(false);
    }
  }

  async function onStockAdjust(side: "grant" | "revoke") {
    if (!detail) return;
    const qty = Number(stockQty);
    if (!Number.isInteger(qty) || qty <= 0) {
      setError("Enter a whole share quantity greater than zero");
      return;
    }
    if (!stockListingId) {
      setError("Pick a listed company");
      return;
    }
    if (!stockReason.trim()) {
      setError("A reason is required for stock changes");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const body = {
        listingId: stockListingId,
        qty,
        reason: stockReason.trim(),
      };
      if (side === "grant") {
        await adminStockGrant(detail.accountId, body);
      } else {
        await adminStockRevoke(detail.accountId, body);
      }
      setStockReason("");
      await reloadDetail(detail.accountId);
      await reloadList(query, sort, order, listOffset);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Stock change failed");
    } finally {
      setBusy(false);
    }
  }

  async function onUnlock() {
    if (!detail || !unlockAppId) return;
    setBusy(true);
    setError(null);
    try {
      await adminUnlockApp(detail.accountId, { appId: unlockAppId });
      await reloadDetail(detail.accountId);
      await reloadList(query, sort, order, listOffset);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unlock failed");
    } finally {
      setBusy(false);
    }
  }

  async function onBlockToggle() {
    if (!detail) return;
    setBusy(true);
    setError(null);
    try {
      if (detail.blocked) {
        await adminUnblockPlayer(detail.accountId);
      } else {
        await adminBlockPlayer(detail.accountId);
      }
      await reloadDetail(detail.accountId);
      await reloadList(query, sort, order, listOffset);
      const status = await adminFetchStatus();
      setStats(status.stats);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Block change failed");
    } finally {
      setBusy(false);
    }
  }

  async function onDelete() {
    if (!detail) return;
    setBusy(true);
    setError(null);
    try {
      await adminDeletePlayer(detail.accountId, {
        confirmIdentity: deleteIdentity,
        confirmPhrase: deletePhrase,
      });
      setSelectedId(null);
      setDetail(null);
      await reloadList(query, sort, order, listOffset);
      const status = await adminFetchStatus();
      setStats(status.stats);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setBusy(false);
    }
  }

  async function onSyndicateKick() {
    if (!detail) return;
    setBusy(true);
    setError(null);
    try {
      await adminSyndicateKick(detail.accountId);
      await reloadDetail(detail.accountId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Syndicate kick failed");
    } finally {
      setBusy(false);
    }
  }

  async function onSyndicateDissolve() {
    if (!detail) return;
    setBusy(true);
    setError(null);
    try {
      await adminSyndicateDissolve(detail.accountId);
      await reloadDetail(detail.accountId);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Syndicate dissolve failed",
      );
    } finally {
      setBusy(false);
    }
  }

  async function onSyndicatePurgeChat() {
    if (!detail) return;
    setBusy(true);
    setError(null);
    try {
      await adminSyndicatePurgeChat(detail.accountId);
      await reloadDetail(detail.accountId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chat purge failed");
    } finally {
      setBusy(false);
    }
  }

  async function onGenerateInvite() {
    setBusy(true);
    setError(null);
    setCopiedInvite(false);
    try {
      const created = await adminCreateInvite();
      setFreshInviteCode(created.invite.code);
      await reloadInvites();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invite create failed");
    } finally {
      setBusy(false);
    }
  }

  async function onCopyInvite() {
    if (!freshInviteCode) return;
    try {
      await navigator.clipboard.writeText(freshInviteCode);
      setCopiedInvite(true);
    } catch {
      setError("Copy failed. Select the code and copy it yourself.");
    }
  }

  async function onRevokeInvite(inviteId: string) {
    setBusy(true);
    setError(null);
    try {
      await adminRevokeInvite(inviteId);
      await reloadInvites();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invite revoke failed");
    } finally {
      setBusy(false);
    }
  }

  async function refreshAfterModeration() {
    await reloadReports(reportFilter);
    const status = await adminFetchStatus();
    setStats(status.stats);
    await reloadList(query, sort, order, listOffset);
  }

  async function onIgnoreReport(reportId: string) {
    setBusy(true);
    setError(null);
    try {
      await adminIgnoreReport(reportId);
      await refreshAfterModeration();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ignore failed");
    } finally {
      setBusy(false);
    }
  }

  async function onWarnReport(reportId: string) {
    setBusy(true);
    setError(null);
    try {
      await adminWarnFromReport(reportId, {
        note: moderationNote.trim() || undefined,
      });
      setModerationNote("");
      await refreshAfterModeration();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Warn failed");
    } finally {
      setBusy(false);
    }
  }

  async function onMuteReport(reportId: string) {
    setBusy(true);
    setError(null);
    try {
      await adminMuteFromReport(reportId, {
        hours: muteHours,
        note: moderationNote.trim() || undefined,
      });
      setModerationNote("");
      await refreshAfterModeration();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Mute failed");
    } finally {
      setBusy(false);
    }
  }

  async function onBlockReport(reportId: string) {
    setBusy(true);
    setError(null);
    try {
      await adminBlockFromReport(reportId);
      await refreshAfterModeration();
      if (selectedId) {
        await reloadDetail(selectedId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Block failed");
    } finally {
      setBusy(false);
    }
  }

  async function onReportFilter(next: AdminReportStatus | "all") {
    setReportFilter(next);
    setBusy(true);
    setError(null);
    try {
      await reloadReports(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load reports");
    } finally {
      setBusy(false);
    }
  }

  async function onSyndicateMute() {
    if (!detail) return;
    setBusy(true);
    setError(null);
    try {
      await adminSyndicateMute(detail.accountId);
      await reloadDetail(detail.accountId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chat mute failed");
    } finally {
      setBusy(false);
    }
  }

  const phase = resolveLoadPhase({
    loading,
    error,
    settled: stats != null || Boolean(error),
    isEmpty: false,
  });

  return (
    <div className={styles.shell} data-app="admin" role="dialog" aria-modal="true">
      <header className={styles.header}>
        <button type="button" className={styles.back} onClick={onClose}>
          Close
        </button>
        <div className={styles.brandBlock}>
          <h1 className={styles.brand}>Admin</h1>
          <p className={styles.tagline}>Player tools for testing</p>
        </div>
      </header>

      <main className={styles.main}>
        {phase === "loading" && (
          <LoadingBlock label="Loading Admin…" size={18} />
        )}

        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}

        {stats && <StatsPanel stats={stats} />}

        {stats && (
          <section className={styles.panel} aria-label="Moderation queue">
            <h2 className={styles.sectionTitle}>Moderation queue</h2>
            <p className={styles.meta}>
              Player reports from UserFaces and Syndicate chat. Existing
              reports stay in this list.
            </p>
            <div className={styles.row}>
              <select
                className={styles.select}
                value={reportFilter}
                onChange={(event) =>
                  void onReportFilter(
                    event.target.value as AdminReportStatus | "all",
                  )
                }
                aria-label="Filter reports by status"
                disabled={busy}
              >
                <option value="pending">Pending</option>
                <option value="all">All</option>
                <option value="ignored">Ignored</option>
                <option value="warned">Warned</option>
                <option value="muted">Muted</option>
                <option value="blocked">Blocked</option>
              </select>
              <select
                className={styles.select}
                value={String(muteHours)}
                onChange={(event) => setMuteHours(Number(event.target.value))}
                aria-label="Mute duration"
                disabled={busy}
              >
                {ADMIN_MUTE_PRESET_HOURS.map((hours) => (
                  <option key={hours} value={hours}>
                    Mute {muteHoursLabel(hours)}
                  </option>
                ))}
              </select>
            </div>
            <input
              className={styles.input}
              value={moderationNote}
              onChange={(event) => setModerationNote(event.target.value)}
              placeholder="Optional note for warn or mute"
              aria-label="Optional note for warn or mute"
              maxLength={500}
            />
            <p className={styles.meta}>
              Showing {reports.length} of {reportTotal}
            </p>
            <ul className={styles.reportList}>
              {reports.map((report) => (
                <li key={report.id} className={styles.reportCard}>
                  <div className={styles.reportHead}>
                    <span className={styles.inviteStatus}>
                      {reportStatusLabel(report.status)}
                    </span>
                    <span className={styles.playerMeta}>
                      {reportSourceLabel(report.source)}, {report.reason}
                    </span>
                  </div>
                  <p className={styles.reportWho}>
                    Reported{" "}
                    <strong>
                      {report.reportedNick ?? report.reportedEmail}
                    </strong>
                    {" "}
                    by {report.reporterNick ?? report.reporterEmail}
                  </p>
                  {report.snapshotBody ? (
                    <p className={styles.reportBody}>{report.snapshotBody}</p>
                  ) : (
                    <p className={styles.playerMeta}>
                      Profile report
                      {report.snapshotNick ? `, ${report.snapshotNick}` : ""}
                    </p>
                  )}
                  {report.note ? (
                    <p className={styles.playerMeta}>Note: {report.note}</p>
                  ) : null}
                  <p className={styles.playerMeta}>
                    {formatWhen(report.createdAt)}
                  </p>
                  {report.status === "pending" && (
                    <div className={styles.reportActions}>
                      <button
                        type="button"
                        className={styles.secondary}
                        disabled={busy}
                        onClick={() => void onIgnoreReport(report.id)}
                      >
                        Ignore
                      </button>
                      <button
                        type="button"
                        className={styles.secondary}
                        disabled={busy}
                        onClick={() => void onWarnReport(report.id)}
                      >
                        Warn
                      </button>
                      <button
                        type="button"
                        className={styles.secondary}
                        disabled={busy}
                        onClick={() => void onMuteReport(report.id)}
                      >
                        Mute
                      </button>
                      <button
                        type="button"
                        className={styles.danger}
                        disabled={busy}
                        onClick={() => void onBlockReport(report.id)}
                      >
                        Block account
                      </button>
                    </div>
                  )}
                </li>
              ))}
              {reports.length === 0 && (
                <li className={styles.empty}>No reports in this filter.</li>
              )}
            </ul>
          </section>
        )}

        {stats && (
          <section className={styles.panel} aria-label="Invite codes">
            <h2 className={styles.sectionTitle}>Invite codes</h2>
            <p className={styles.meta}>
              Registration is open without a code. Keep these tools if you set
              registration mode back to invite.
            </p>
            <div className={styles.row}>
              <button
                type="button"
                className={styles.primary}
                disabled={busy}
                onClick={() => void onGenerateInvite()}
              >
                Generate invite
              </button>
            </div>
            {freshInviteCode && (
              <div className={styles.inviteOnce} role="status">
                <p className={styles.dangerTitle}>
                  Copy this code now. It will not be shown again.
                </p>
                <code className={styles.inviteCode}>{freshInviteCode}</code>
                <button
                  type="button"
                  className={styles.secondary}
                  onClick={() => void onCopyInvite()}
                >
                  {copiedInvite ? "Copied" : "Copy code"}
                </button>
              </div>
            )}
            <ul className={styles.inviteList}>
              {invites.map((invite) => (
                <li key={invite.id} className={styles.inviteRow}>
                  <div className={styles.inviteMain}>
                    <span className={styles.invitePrefix}>
                      {invite.prefix}...
                    </span>
                    <span className={styles.inviteStatus}>{invite.status}</span>
                    {invite.status === "used" && (
                      <span className={styles.playerMeta}>
                        Used by{" "}
                        {invite.usedByNick ??
                          invite.usedByEmail ??
                          "deleted account"}
                      </span>
                    )}
                    <span className={styles.playerMeta}>
                      {formatWhen(invite.createdAt)}
                    </span>
                  </div>
                  {invite.status === "unused" && (
                    <button
                      type="button"
                      className={styles.secondary}
                      disabled={busy}
                      onClick={() => void onRevokeInvite(invite.id)}
                    >
                      Revoke
                    </button>
                  )}
                </li>
              ))}
              {invites.length === 0 && (
                <li className={styles.empty}>No invite codes yet.</li>
              )}
            </ul>
          </section>
        )}

        {stats && (
          <section className={styles.panel} aria-label="Find players">
            <h2 className={styles.sectionTitle}>Find players</h2>
            <form className={styles.searchRow} onSubmit={onSearch}>
              <input
                className={styles.input}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by name or email"
                aria-label="Search by name or email"
              />
              <button type="submit" className={styles.primary} disabled={busy}>
                <BusyLabel busy={busy} idle="Search" pending="Searching…" />
              </button>
            </form>
            <div className={styles.row}>
              <select
                className={styles.select}
                value={sort}
                onChange={(event) =>
                  void onSortChange(event.target.value as AdminPlayerSortKey)
                }
                aria-label="Sort players"
                disabled={busy}
              >
                {ADMIN_PLAYER_SORT_KEYS.map((key) => (
                  <option key={key} value={key}>
                    Sort: {SORT_LABELS[key]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className={styles.secondary}
                disabled={busy}
                onClick={() => void onOrderToggle()}
              >
                {order === "desc" ? "Descending" : "Ascending"}
              </button>
            </div>
            <p className={styles.meta}>
              Showing {players.length === 0 ? 0 : listOffset + 1}
              {"–"}
              {listOffset + players.length} of {total}
            </p>
            <ul className={styles.playerList}>
              {players.map((player) => (
                <li key={player.accountId}>
                  <button
                    type="button"
                    className={
                      selectedId === player.accountId
                        ? styles.playerActive
                        : styles.playerBtn
                    }
                    onClick={() => void onSelectPlayer(player.accountId)}
                    disabled={busy}
                  >
                    <span className={styles.playerName}>
                      {player.nick ? (
                        <PlayerName nick={player.nick} />
                      ) : (
                        "(no UserFaces name)"
                      )}
                    </span>
                    <span className={styles.playerMeta}>
                      Level {player.playerLevel} · {formatMoney(player.money)}{" "}
                      money · net {formatMoney(player.netWorth)}
                    </span>
                    <span className={styles.playerMeta}>
                      {serverLevelsLine(player.serverLevels)}
                    </span>
                    <span className={styles.playerMeta}>
                      Apps {player.installedAppCount}
                      {player.company
                        ? ` · ${player.company.name} (${player.company.role})`
                        : ""}
                      {player.syndicate
                        ? ` · ${player.syndicate.name} (${player.syndicate.role})`
                        : ""}
                      {player.aiAgentCount > 0
                        ? ` · DataCrawlers ${player.aiAgentCount}`
                        : ""}
                    </span>
                    <span className={styles.playerMeta}>
                      Stock {formatMoney(player.stock.shareCount)} shares ·{" "}
                      {statusBits(player)}
                      {player.reportCount > 0
                        ? ` · reports ${player.reportCount}`
                        : ""}
                    </span>
                  </button>
                </li>
              ))}
              {players.length === 0 && (
                <li className={styles.empty}>No players match this search.</li>
              )}
            </ul>
            <div className={styles.row}>
              <button
                type="button"
                className={styles.secondary}
                disabled={busy || listOffset <= 0}
                onClick={() => void onPage(-1)}
              >
                Previous
              </button>
              <button
                type="button"
                className={styles.secondary}
                disabled={busy || listOffset + players.length >= total}
                onClick={() => void onPage(1)}
              >
                Next
              </button>
            </div>
          </section>
        )}

        {detail && (
          <section className={styles.panel} aria-label="Player details">
            <h2 className={styles.sectionTitle}>
              {detail.nick ? (
                <PlayerName nick={detail.nick} />
              ) : (
                detail.email
              )}
            </h2>
            <p className={styles.meta}>
              Email: {detail.email ?? "Email removed"}
              {" · "}
              {statusBits(detail)}
            </p>
            <dl className={styles.detailGrid}>
              <div>
                <dt>Money</dt>
                <dd>{formatMoney(detail.money)}</dd>
              </div>
              <div>
                <dt>Net worth</dt>
                <dd>{formatMoney(detail.netWorth)}</dd>
              </div>
              <div>
                <dt>Player level</dt>
                <dd>{detail.playerLevel}</dd>
              </div>
              <div>
                <dt>DataCrawlers</dt>
                <dd>{detail.aiAgentCount}</dd>
              </div>
              <div>
                <dt>Reports received</dt>
                <dd>{detail.reportCount}</dd>
              </div>
              <div>
                <dt>Registered</dt>
                <dd>{formatDate(detail.createdAt)}</dd>
              </div>
              <div>
                <dt>Last access</dt>
                <dd>
                  {detail.lastAccessAt
                    ? formatWhen(detail.lastAccessAt)
                    : "Never"}
                </dd>
              </div>
              <div>
                <dt>Muted until</dt>
                <dd>
                  {detail.muted && detail.mutedUntil
                    ? formatWhen(detail.mutedUntil)
                    : "No"}
                </dd>
              </div>
            </dl>

            <h3 className={styles.subTitle}>ServerHub levels</h3>
            <p className={styles.meta}>
              {serverLevelsLine(detail.serverLevels)}
            </p>
            <div className={styles.levelGrid}>
              {SERVER_LEVEL_FIELDS.map(({ axis, key }) => (
                <label key={axis} className={styles.levelField}>
                  <span>
                    {SERVER_AXIS_LABELS[axis]}{" "}
                    <small>max {ADMIN_SERVER_AXIS_MAX_LEVEL[axis]}</small>
                  </span>
                  <input
                    className={styles.inputNarrow}
                    inputMode="numeric"
                    value={serverLevelDraft[key]}
                    disabled={busy || Boolean(detail.anonymizedAt)}
                    onChange={(e) =>
                      setServerLevelDraft((prev) => ({
                        ...prev,
                        [key]: e.target.value,
                      }))
                    }
                    aria-label={`${SERVER_AXIS_LABELS[axis]} level`}
                  />
                </label>
              ))}
            </div>
            <p className={styles.meta}>
              Sets levels directly, no money moves. Disk 0 removes the server
              and needs every other level at 0. Disk never shrinks below stored
              data.
            </p>
            <div className={styles.row}>
              <button
                type="button"
                className={styles.primary}
                disabled={busy || Boolean(detail.anonymizedAt)}
                onClick={() => void onSaveServerLevels()}
              >
                Save ServerHub levels
              </button>
              <button
                type="button"
                className={styles.secondary}
                disabled={busy}
                onClick={() =>
                  setServerLevelDraft(serverLevelDraftFrom(detail.serverLevels))
                }
              >
                Reset
              </button>
            </div>
            <p className={styles.meta}>
              Parallel Threads {detail.serverLevels.parallelThreadsLevel}
              {" · Dead Drop Donut "}
              {detail.serverLevels.deadDropQuietKeysLevel}/
              {detail.serverLevels.deadDropBotBlanketLevel}/
              {detail.serverLevels.deadDropQuickCoolLevel}/
              {detail.serverLevels.deadDropSoftRestartLevel}
              {" · B.I.T.C.H. continuous delete "}
              {detail.serverLevels.bitchContinuousDeleteLevel}
            </p>

            <h3 className={styles.subTitle}>Stock&Tonic</h3>
            <p className={styles.meta}>
              {formatMoney(detail.stock.shareCount)} shares in{" "}
              {detail.stock.positionCount} positions · market{" "}
              {formatMoney(detail.stock.marketValue)} · cost{" "}
              {formatMoney(detail.stock.costBasis)} · P&amp;L{" "}
              {formatMoney(detail.stock.pnl)}
            </p>
            {detail.stockHoldings.length > 0 ? (
              <ul className={styles.actionList}>
                {detail.stockHoldings.map((row) => (
                  <li key={row.listingId}>
                    {row.companyName} · {formatMoney(row.shares)} shares · avg{" "}
                    {formatMoney(row.avgCost)} · last {formatMoney(row.price)}
                  </li>
                ))}
              </ul>
            ) : (
              <p className={styles.meta}>No share holdings.</p>
            )}
            {detail.listedCompanies.length === 0 ? (
              <p className={styles.meta}>
                No listed companies available for grant or revoke.
              </p>
            ) : (
              <>
                <div className={styles.row}>
                  <select
                    className={styles.select}
                    value={stockListingId}
                    onChange={(e) => setStockListingId(e.target.value)}
                    aria-label="Listed company"
                  >
                    {detail.listedCompanies.map((row) => (
                      <option key={row.listingId} value={row.listingId}>
                        {row.companyName} · last {formatMoney(row.price)} · bank{" "}
                        {formatMoney(row.bankInventory)}
                      </option>
                    ))}
                  </select>
                  <input
                    className={styles.inputNarrow}
                    inputMode="numeric"
                    value={stockQty}
                    onChange={(e) => setStockQty(e.target.value)}
                    aria-label="Share quantity"
                  />
                </div>
                <input
                  className={styles.input}
                  value={stockReason}
                  onChange={(e) => setStockReason(e.target.value)}
                  placeholder="Required reason"
                  aria-label="Stock change reason"
                />
                <div className={styles.row}>
                  <button
                    type="button"
                    className={styles.primary}
                    disabled={busy || !stockListingId}
                    onClick={() => void onStockAdjust("grant")}
                  >
                    Grant shares
                  </button>
                  <button
                    type="button"
                    className={styles.secondary}
                    disabled={busy || !stockListingId}
                    onClick={() => void onStockAdjust("revoke")}
                  >
                    Revoke shares
                  </button>
                </div>
              </>
            )}

            <h3 className={styles.subTitle}>Company</h3>
            {detail.company ? (
              <p className={styles.meta}>
                {detail.company.name} · {detail.company.role}
              </p>
            ) : (
              <p className={styles.meta}>No company job.</p>
            )}

            <h3 className={styles.subTitle}>F.I.G.A.</h3>
            <p className={styles.meta}>
              Best score{" "}
              {detail.figaBestScore
                ? formatMoney(Number(detail.figaBestScore))
                : "none"}
              {detail.figaHasSuspectRuns
                ? ` · suspect runs ${detail.figaSuspectRunCount}`
                : " · no suspect runs"}
            </p>
            <p className={styles.meta}>
              Exact best level cleared is not stored (only best score).
            </p>

            <h3 className={styles.subTitle}>Unlocked apps</h3>
            <ul className={styles.chipList}>
              {detail.installedApps.map((id) => (
                <li key={id}>{OS_APPS[id]?.name ?? id}</li>
              ))}
            </ul>

            <h3 className={styles.subTitle}>Syndicate Coordinator</h3>
            {detail.syndicate ? (
              <>
                <p className={styles.meta}>
                  {detail.syndicate.name} · {detail.syndicate.role} ·{" "}
                  {detail.syndicate.memberCount} members · vault{" "}
                  {formatMoney(detail.syndicate.vaultMoney)} · chat{" "}
                  {detail.syndicate.chatMessageCount}
                </p>
                <div className={styles.row}>
                  <button
                    type="button"
                    className={styles.secondary}
                    disabled={busy || detail.syndicate.role === "leader"}
                    onClick={() => void onSyndicateKick()}
                  >
                    Kick from syndicate
                  </button>
                  <button
                    type="button"
                    className={styles.secondary}
                    disabled={busy}
                    onClick={() => void onSyndicateMute()}
                  >
                    Mute chat
                  </button>
                  <button
                    type="button"
                    className={styles.secondary}
                    disabled={busy}
                    onClick={() => void onSyndicatePurgeChat()}
                  >
                    Purge chat
                  </button>
                  <button
                    type="button"
                    className={styles.danger}
                    disabled={busy}
                    onClick={() => void onSyndicateDissolve()}
                  >
                    Dissolve syndicate
                  </button>
                </div>
              </>
            ) : (
              <p className={styles.meta}>Not in an active syndicate.</p>
            )}

            <h3 className={styles.subTitle}>Add or remove money</h3>
            <div className={styles.row}>
              <input
                className={styles.inputNarrow}
                inputMode="numeric"
                value={moneyAmount}
                onChange={(e) => setMoneyAmount(e.target.value)}
                aria-label="Money amount"
              />
              <input
                className={styles.input}
                value={moneyMemo}
                onChange={(e) => setMoneyMemo(e.target.value)}
                placeholder="Required reason"
                aria-label="Money change reason"
              />
            </div>
            <div className={styles.row}>
              <button
                type="button"
                className={styles.primary}
                disabled={busy}
                onClick={() => void onAdjustMoney(1)}
              >
                Add money
              </button>
              <button
                type="button"
                className={styles.secondary}
                disabled={busy}
                onClick={() => void onAdjustMoney(-1)}
              >
                Remove money
              </button>
            </div>

            <h3 className={styles.subTitle}>Unlock an app</h3>
            {detail.unlockableApps.length === 0 ? (
              <p className={styles.meta}>All Store apps are already unlocked.</p>
            ) : (
              <div className={styles.row}>
                <select
                  className={styles.select}
                  value={unlockAppId}
                  onChange={(e) =>
                    setUnlockAppId(e.target.value as StoreCatalogId)
                  }
                  aria-label="App to unlock"
                >
                  {detail.unlockableApps.map((id) => (
                    <option key={id} value={id}>
                      {STORE_CATALOG[id].name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={styles.primary}
                  disabled={busy || !unlockAppId}
                  onClick={() => void onUnlock()}
                >
                  Unlock
                </button>
              </div>
            )}

            <h3 className={styles.subTitle}>Recent actions</h3>
            <ul className={styles.actionList}>
              {detail.recentActions.map((action) => (
                <li key={`${action.kind}-${action.id}`}>
                  {action.kind === "money" ? (
                    <>
                      Money {action.amount >= 0 ? "+" : ""}
                      {formatMoney(action.amount)} ({action.ledgerKind}) ·{" "}
                      {formatWhen(action.createdAt)}
                    </>
                  ) : (
                    <>
                      Hack {action.hackType} on {action.targetLabel} (
                      {action.status}) · {formatWhen(action.createdAt)}
                    </>
                  )}
                </li>
              ))}
              {detail.recentActions.length === 0 && (
                <li className={styles.empty}>No recent money or hack actions.</li>
              )}
            </ul>

            <h3 className={styles.subTitle}>Amarket audit</h3>
            <ul className={styles.actionList}>
              {(detail.amarketAudit ?? []).map((row) => (
                <li key={row.id}>
                  {row.kind} · {formatWhen(row.createdAt)}
                </li>
              ))}
              {(detail.amarketAudit ?? []).length === 0 && (
                <li className={styles.empty}>No Amarket events.</li>
              )}
            </ul>

            <h3 className={styles.subTitle}>F.I.G.A. review</h3>
            <ul className={styles.actionList}>
              {(detail.figaAudit ?? []).map((row) => (
                <li key={row.id}>
                  {figaAuditKindLabel(row.kind)} · score {row.score} ·{" "}
                  {formatWhen(row.createdAt)}
                </li>
              ))}
              {(detail.figaAudit ?? []).length === 0 && (
                <li className={styles.empty}>
                  No flagged F.I.G.A. scores. Scores are never removed.
                </li>
              )}
            </ul>

            <h3 className={styles.subTitle}>Account controls</h3>
            <p className={styles.meta}>
              Public name uses the same length and uniqueness rules as
              UserFaces. Labeled bots may keep the -bot suffix or drop it; the
              account stays a labeled bot in Admin either way.
            </p>
            <div className={styles.row}>
              <input
                className={styles.input}
                value={renameNick}
                maxLength={24}
                onChange={(e) => setRenameNick(e.target.value)}
                aria-label="New public name"
              />
              <button
                type="button"
                className={styles.secondary}
                disabled={busy || Boolean(detail.anonymizedAt)}
                onClick={() => void onCardRename()}
              >
                Rename
              </button>
              {detail.isBot && botNickWithoutSuffix(detail.nick) ? (
                <button
                  type="button"
                  className={styles.secondary}
                  disabled={busy || Boolean(detail.anonymizedAt)}
                  onClick={() =>
                    void onCardRename(botNickWithoutSuffix(detail.nick) ?? "")
                  }
                >
                  Remove -bot suffix
                </button>
              ) : null}
            </div>
            {detail.isBot ? (
              <div className={styles.row}>
                <button
                  type="button"
                  className={styles.secondary}
                  disabled={busy || Boolean(detail.anonymizedAt)}
                  onClick={() => void onBotEnabledToggle()}
                >
                  {detail.botEnabled === false
                    ? "Turn bot activity on"
                    : "Turn bot activity off"}
                </button>
              </div>
            ) : null}
            <div className={styles.row}>
              <button
                type="button"
                className={styles.secondary}
                disabled={busy}
                onClick={() => void onBlockToggle()}
              >
                {detail.blocked ? "Unblock account" : "Block account"}
              </button>
            </div>
            <p className={styles.meta}>
              Global mute{" "}
              {detail.mutedUntil
                ? `until ${formatWhen(detail.mutedUntil)}`
                : "not active"}
              .
            </p>
            <div className={styles.row}>
              <select
                className={styles.select}
                value={cardMuteHours}
                onChange={(e) => setCardMuteHours(Number(e.target.value))}
                aria-label="Mute duration"
              >
                {[1, 6, 24, 168, 720].map((hours) => (
                  <option key={hours} value={hours}>
                    Mute {muteHoursLabel(hours)}
                  </option>
                ))}
              </select>
              <input
                className={styles.input}
                value={cardMuteReason}
                onChange={(e) => setCardMuteReason(e.target.value)}
                placeholder="Required reason"
                aria-label="Mute reason"
              />
            </div>
            <div className={styles.row}>
              <button
                type="button"
                className={styles.secondary}
                disabled={busy}
                onClick={() => void onCardMute()}
              >
                Mute account
              </button>
              <button
                type="button"
                className={styles.secondary}
                disabled={busy || !detail.mutedUntil}
                onClick={() => void onCardUnmute()}
              >
                Unmute account
              </button>
            </div>

            <div className={styles.dangerBox}>
              <p className={styles.dangerTitle}>Close and anonymize account</p>
              {detail.anonymizedAt ? (
                <p className={styles.meta}>
                  Already closed {formatWhen(detail.anonymizedAt)}. Email and
                  profile are removed. Players no longer see this account.
                </p>
              ) : detail.accountId === selfAccountId ? (
                <p className={styles.meta}>
                  You cannot close your own account from Admin. Use Account in
                  the OS, or ask another admin.
                </p>
              ) : (
                <>
                  <p className={styles.meta}>
                    The account closes. Players no longer see it. Email,
                    password, and profile are removed. Chat and game history
                    stay. Type the player name exactly
                    {detail.nick ? ` (${detail.nick})` : ""} and the word{" "}
                    {ADMIN_DELETE_CONFIRM_PHRASE}.
                  </p>
                  <input
                    className={styles.input}
                    value={deleteIdentity}
                    onChange={(e) => setDeleteIdentity(e.target.value)}
                    placeholder={detail.nick ?? detail.email ?? ""}
                    aria-label="Confirm player name"
                  />
                  <input
                    className={styles.input}
                    value={deletePhrase}
                    onChange={(e) => setDeletePhrase(e.target.value)}
                    placeholder={ADMIN_DELETE_CONFIRM_PHRASE}
                    aria-label="Confirm anonymize phrase"
                  />
                  <button
                    type="button"
                    className={styles.danger}
                    disabled={busy}
                    onClick={() => void onDelete()}
                  >
                    Close and anonymize
                  </button>
                </>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

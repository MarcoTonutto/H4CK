import { useCallback, useEffect, useState } from "react";
import {
  ADMIN_DELETE_CONFIRM_PHRASE,
  OS_APPS,
  STORE_CATALOG,
  type AdminInviteCodeListItem,
  type AdminPlayerDetail,
  type AdminPlayerListItem,
  type AdminGameStats,
  type StoreCatalogId,
} from "@h4ck/shared";
import {
  adminAdjustMoney,
  adminBlockPlayer,
  adminCreateInvite,
  adminDeletePlayer,
  adminFetchInvites,
  adminFetchPlayer,
  adminFetchPlayers,
  adminFetchStatus,
  adminRevokeInvite,
  adminSyndicateDissolve,
  adminSyndicateKick,
  adminSyndicateMute,
  adminSyndicatePurgeChat,
  adminUnblockPlayer,
  adminUnlockApp,
} from "../api/client";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { PlayerName } from "../components/PlayerName";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./Admin.module.css";

interface Props {
  onClose: () => void;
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
      </dl>
    </section>
  );
}

export function AdminApp({ onClose }: Props) {
  const [stats, setStats] = useState<AdminGameStats | null>(null);
  const [query, setQuery] = useState("");
  const [players, setPlayers] = useState<AdminPlayerListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AdminPlayerDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moneyAmount, setMoneyAmount] = useState("1000");
  const [moneyMemo, setMoneyMemo] = useState("");
  const [unlockAppId, setUnlockAppId] = useState<StoreCatalogId | "">("");
  const [deleteIdentity, setDeleteIdentity] = useState("");
  const [deletePhrase, setDeletePhrase] = useState("");
  const [invites, setInvites] = useState<AdminInviteCodeListItem[]>([]);
  const [freshInviteCode, setFreshInviteCode] = useState<string | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const reloadList = useCallback(async (q: string) => {
    const result = await adminFetchPlayers(q);
    setPlayers(result.players);
    setTotal(result.total);
  }, []);

  const reloadDetail = useCallback(async (accountId: string) => {
    const next = await adminFetchPlayer(accountId);
    setDetail(next);
    if (next.unlockableApps[0]) {
      setUnlockAppId(next.unlockableApps[0]);
    } else {
      setUnlockAppId("");
    }
  }, []);

  const reloadInvites = useCallback(async () => {
    const result = await adminFetchInvites();
    setInvites(result.invites);
  }, []);

  const bootstrap = useCallback(async () => {
    const status = await adminFetchStatus();
    setStats(status.stats);
    await reloadList("");
    await reloadInvites();
  }, [reloadList, reloadInvites]);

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
      await reloadList(query);
      setSelectedId(null);
      setDetail(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed");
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
    setBusy(true);
    setError(null);
    try {
      await adminAdjustMoney(detail.accountId, {
        amount: sign * raw,
        memo: moneyMemo.trim() || undefined,
      });
      await reloadDetail(detail.accountId);
      const status = await adminFetchStatus();
      setStats(status.stats);
      await reloadList(query);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Money change failed");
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
      await reloadList(query);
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
      await reloadList(query);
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
      await reloadList(query);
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
          <section className={styles.panel} aria-label="Invite codes">
            <h2 className={styles.sectionTitle}>Invite codes</h2>
            <p className={styles.meta}>
              New accounts need a one-time invite. Existing accounts keep
              working without one.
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
            <p className={styles.meta}>
              Showing {players.length} of {total}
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
                      {formatMoney(player.money)} money
                      {player.blocked ? " · blocked" : ""}
                      {player.isAdmin ? " · admin" : ""}
                    </span>
                  </button>
                </li>
              ))}
              {players.length === 0 && (
                <li className={styles.empty}>No players match this search.</li>
              )}
            </ul>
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
              Email: {detail.email}
              {detail.blocked ? " · Blocked" : ""}
              {detail.isAdmin ? " · Admin" : ""}
            </p>
            <p className={styles.moneyLine}>
              Money: <strong>{formatMoney(detail.money)}</strong>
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
                placeholder="Optional note"
                aria-label="Optional note"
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

            <div className={styles.dangerBox}>
              <p className={styles.dangerTitle}>Delete account forever</p>
              <p className={styles.meta}>
                Type the player name exactly
                {detail.nick ? ` (${detail.nick})` : " (their email)"} and the
                word {ADMIN_DELETE_CONFIRM_PHRASE}.
              </p>
              <input
                className={styles.input}
                value={deleteIdentity}
                onChange={(e) => setDeleteIdentity(e.target.value)}
                placeholder={detail.nick ?? detail.email}
                aria-label="Confirm player name"
              />
              <input
                className={styles.input}
                value={deletePhrase}
                onChange={(e) => setDeletePhrase(e.target.value)}
                placeholder={ADMIN_DELETE_CONFIRM_PHRASE}
                aria-label="Confirm delete phrase"
              />
              <button
                type="button"
                className={styles.danger}
                disabled={busy}
                onClick={() => void onDelete()}
              >
                Delete account
              </button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

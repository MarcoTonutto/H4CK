import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
} from "react";
import {
  REPORT_REASONS,
  SYNDICATE_CHAT_MESSAGE_MAX,
  SYNDICATE_VAULT_LOOT_SHARE_OPTIONS,
  syndicateGroupAttackHackTypesForTarget,
  type ReportReason,
  type SyndicateChatMessage,
  type SyndicateGroupAttackHackType,
  type SyndicateGroupAttackTargetKind,
  type SyndicateGroupAttackView,
  type SyndicateStatusResponse,
  type SyndicateUpgradeId,
  type SyndicateVaultLootShare,
} from "@h4ck/shared";
import {
  acceptSyndicateInvite,
  acceptSyndicateJoinRequest,
  buySyndicateUpgrade,
  cancelSyndicateAttack,
  cancelSyndicateJoinRequest,
  createSyndicate,
  createSyndicateAttack,
  declineSyndicateInvite,
  declineSyndicateJoinRequest,
  depositToSyndicateVault,
  dissolveSyndicate,
  fetchSyndicate,
  fetchSyndicateAttacks,
  fetchSyndicateChat,
  inviteToSyndicate,
  joinSyndicateAttack,
  kickSyndicateMember,
  leaveSyndicate,
  leaveSyndicateAttack,
  muteSyndicateChatMember,
  reportSyndicateChatMessage,
  requestSyndicateJoin,
  searchH4ckTargets,
  searchSyndicates,
  searchUserFaces,
  sellSyndicateInventory,
  sendSyndicateChat,
  setSyndicateVaultLootShare,
  setSyndicateVice,
  transferSyndicateLeadership,
  unmuteSyndicateChatMember,
} from "../api/client";
import { ChatMessageLine } from "../components/ChatMessageLine";
import { BusyLabel, LoadingBlock } from "../components/Loading";
import { PlayerName } from "../components/PlayerName";
import {
  normalizeTargetSearchQuery,
  shouldFetchTargetSearch,
} from "../lib/h4ckTargetSearch";
import { resolveLoadPhase } from "../lib/loadState";
import styles from "./SyndicateCoordinator.module.css";

interface Props {
  onClose: () => void;
}

type TabId = "roster" | "attacks" | "vault" | "upgrades" | "chat";

const RAIL: { id: TabId; label: string; code: string }[] = [
  { id: "roster", label: "Seal", code: "01" },
  { id: "attacks", label: "Ops", code: "02" },
  { id: "vault", label: "Vault", code: "03" },
  { id: "upgrades", label: "Board", code: "04" },
  { id: "chat", label: "Cipher", code: "05" },
];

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

function formatGroupDurationMin(minutes: number): string {
  const total = Math.max(0, Math.ceil(minutes));
  const days = Math.floor(total / (24 * 60));
  const hours = Math.floor((total % (24 * 60)) / 60);
  const mins = total % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0 || days > 0) parts.push(`${hours}h`);
  parts.push(`${mins}m`);
  return parts.join(" ");
}

/** Live remaining clock for a running group strike (ms → h/m/s). */
function formatCountdownMs(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
  }
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

function runStrikeProgress(
  startedAt: string,
  endsAt: string,
  nowMs = Date.now(),
): number {
  const start = Date.parse(startedAt);
  const end = Date.parse(endsAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return 0;
  }
  return Math.min(1, Math.max(0, (nowMs - start) / (end - start)));
}

function useRunCountdown(
  startedAt: string | null,
  endsAt: string | null,
  active: boolean,
): { progress: number; remainingMs: number } {
  const [state, setState] = useState(() => {
    if (!active || !startedAt || !endsAt) {
      return { progress: 0, remainingMs: 0 };
    }
    const end = Date.parse(endsAt);
    return {
      progress: runStrikeProgress(startedAt, endsAt),
      remainingMs: Number.isFinite(end) ? Math.max(0, end - Date.now()) : 0,
    };
  });

  useEffect(() => {
    if (!active || !startedAt || !endsAt) {
      setState({ progress: 0, remainingMs: 0 });
      return;
    }
    let timer = 0;
    const tick = () => {
      const end = Date.parse(endsAt);
      setState({
        progress: runStrikeProgress(startedAt, endsAt),
        remainingMs: Number.isFinite(end) ? Math.max(0, end - Date.now()) : 0,
      });
      timer = window.setTimeout(tick, 1000);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [active, startedAt, endsAt]);

  return state;
}

const HACK_TYPE_LABELS: Record<SyndicateGroupAttackHackType, string> = {
  steal_data: "Data theft",
  scam: "Scam",
  disinfo: "Disinformation",
  spy: "Spy",
  hidden_port: "Hidden port",
  sabotage: "Sabotage",
  block_services: "Block services",
  electoral_interference: "Electoral interference",
};

const RUN_STRIKE_LABELS: Record<SyndicateGroupAttackHackType, string> = {
  steal_data: "Siphoning packets",
  scam: "Draining accounts",
  disinfo: "Seeding noise",
  spy: "Scanning signals",
  hidden_port: "Probing ports",
  sabotage: "Corrupting systems",
  block_services: "Locking services",
  electoral_interference: "Warping ballots",
};

/**
 * CHOICE: total loot from persisted columns only.
 * steal_data → data_qty units; scam → money_take coins.
 */
function formatGroupLootSummary(a: SyndicateGroupAttackView): string | null {
  if (a.status !== "succeeded") return null;
  if (a.hackType === "steal_data") {
    const qty = a.dataQty ?? 0;
    return `Total loot: ${formatMoney(qty)} data`;
  }
  if (a.hackType === "scam") {
    const take = a.moneyTake ?? 0;
    return `Total loot: ${formatMoney(take)} coins`;
  }
  return null;
}

const ACTIVE_OPS_STATUSES = new Set([
  "recruiting",
  "preparing",
  "running",
]);
const CONCLUDED_OPS_STATUSES = new Set(["succeeded", "failed"]);

/** 0..1 charge toward group-attack launch from prep window timestamps. */
function prepChargeProgress(
  startedAt: string,
  endsAt: string,
  nowMs = Date.now(),
): number {
  const start = Date.parse(startedAt);
  const end = Date.parse(endsAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    return 0;
  }
  return Math.min(1, Math.max(0, (nowMs - start) / (end - start)));
}

type PrepChargePhase = "warm" | "sync" | "arm" | "launch";

function prepChargePhase(progress: number): PrepChargePhase {
  if (progress >= 0.92) return "launch";
  if (progress >= 0.66) return "arm";
  if (progress >= 0.33) return "sync";
  return "warm";
}

function usePrepChargeProgress(
  startedAt: string | null,
  endsAt: string | null,
  active: boolean,
): number {
  const [progress, setProgress] = useState(() =>
    active && startedAt && endsAt ? prepChargeProgress(startedAt, endsAt) : 0,
  );

  useEffect(() => {
    if (!active || !startedAt || !endsAt) {
      setProgress(0);
      return;
    }
    let timer = 0;
    const tick = () => {
      setProgress(prepChargeProgress(startedAt, endsAt));
      // One second is enough for a 24 hour window and stays light on phones.
      timer = window.setTimeout(tick, 1000);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, [active, startedAt, endsAt]);

  return progress;
}

function roleClass(role: string): string {
  if (role === "leader") return styles.roleLeader;
  if (role === "vice") return styles.roleVice;
  return styles.roleMember;
}

function roleLabel(role: string): string {
  if (role === "leader") return "Leader";
  if (role === "vice") return "Vice";
  return "Member";
}

function CrestMark() {
  return (
    <img
      className={styles.crest}
      src="/icons/apps/syndicatecoordinator.png"
      width={52}
      height={52}
      alt=""
    />
  );
}

export function SyndicateCoordinatorApp({ onClose }: Props) {
  const [data, setData] = useState<SyndicateStatusResponse | null>(null);
  const [attacks, setAttacks] = useState<SyndicateGroupAttackView[]>([]);
  const [chat, setChat] = useState<SyndicateChatMessage[]>([]);
  const [chatMutedUntil, setChatMutedUntil] = useState<string | null>(null);
  const [chatHistoryLimit, setChatHistoryLimit] = useState(200);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<TabId>("roster");

  const [createName, setCreateName] = useState("");
  const [inviteNick, setInviteNick] = useState("");
  const [inviteHits, setInviteHits] = useState<
    Array<{ nick: string; id: string }>
  >([]);
  const [inviteSearchBusy, setInviteSearchBusy] = useState(false);
  const [syndicateQuery, setSyndicateQuery] = useState("");
  const [syndicateHits, setSyndicateHits] = useState<
    Array<{ id: string; name: string; memberCount: number }>
  >([]);
  const [syndicateSearchBusy, setSyndicateSearchBusy] = useState(false);
  const [depositAmount, setDepositAmount] = useState("");
  const [chatDraft, setChatDraft] = useState("");

  const [attackKind, setAttackKind] =
    useState<SyndicateGroupAttackTargetKind>("company");
  const [attackHack, setAttackHack] =
    useState<SyndicateGroupAttackHackType>("steal_data");
  const [targetQuery, setTargetQuery] = useState("");
  const [targetHits, setTargetHits] = useState<
    Array<{ id: string; label: string }>
  >([]);
  const [targetSearchBusy, setTargetSearchBusy] = useState(false);
  const [selectedTarget, setSelectedTarget] = useState<{
    id: string;
    label: string;
  } | null>(null);

  const hackOptions = useMemo(
    () => syndicateGroupAttackHackTypesForTarget(attackKind),
    [attackKind],
  );

  const reload = useCallback(async () => {
    const status = await fetchSyndicate();
    setData(status);
    if (status.inSyndicate) {
      const attackRes = await fetchSyndicateAttacks();
      setAttacks(attackRes.attacks);
      try {
        const chatRes = await fetchSyndicateChat();
        setChat(chatRes.messages);
        setChatMutedUntil(chatRes.myMutedUntil);
        setChatHistoryLimit(chatRes.historyLimit);
      } catch {
        setChat([]);
      }
    } else {
      setAttacks([]);
      setChat([]);
      setChatMutedUntil(null);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    reload()
      .catch((err) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load Syndicate Coordinator",
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  useEffect(() => {
    if (!hackOptions.includes(attackHack)) {
      setAttackHack(hackOptions[0]!);
    }
  }, [hackOptions, attackHack]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }

  const syn = data?.syndicate ?? null;
  const isLeader = syn?.myRole === "leader";
  const canManage = syn?.myRole === "leader" || syn?.myRole === "vice";

  useEffect(() => {
    if (!data?.inSyndicate || tab !== "attacks") return;
    let cancelled = false;
    const category = attackKind === "company" ? "company" : "nation";
    const q = normalizeTargetSearchQuery(targetQuery);
    const shouldFetch = shouldFetchTargetSearch({
      category,
      query: targetQuery,
    });
    if (!shouldFetch) {
      setTargetHits([]);
      setTargetSearchBusy(false);
      return () => {
        cancelled = true;
      };
    }
    const debounceMs = category === "company" ? 180 : 0;
    const handle = window.setTimeout(() => {
      setTargetSearchBusy(true);
      void searchH4ckTargets({
        kind: category,
        q: q || undefined,
        limit: 12,
      })
        .then((res) => {
          if (cancelled) return;
          setTargetHits(res.results.map((t) => ({ id: t.id, label: t.label })));
        })
        .catch((err) => {
          if (cancelled) return;
          setError(
            err instanceof Error ? err.message : "Target search failed",
          );
          setTargetHits([]);
        })
        .finally(() => {
          if (!cancelled) setTargetSearchBusy(false);
        });
    }, debounceMs);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [data?.inSyndicate, tab, attackKind, targetQuery]);

  useEffect(() => {
    if (!data?.installed || data.inSyndicate) return;
    let cancelled = false;
    const q = syndicateQuery.trim();
    if (q.length < 1) {
      setSyndicateHits([]);
      setSyndicateSearchBusy(false);
      return () => {
        cancelled = true;
      };
    }
    const handle = window.setTimeout(() => {
      setSyndicateSearchBusy(true);
      void searchSyndicates(q)
        .then((res) => {
          if (cancelled) return;
          setSyndicateHits(res.results);
        })
        .catch((err) => {
          if (cancelled) return;
          setError(
            err instanceof Error ? err.message : "Syndicate search failed",
          );
          setSyndicateHits([]);
        })
        .finally(() => {
          if (!cancelled) setSyndicateSearchBusy(false);
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [data?.installed, data?.inSyndicate, syndicateQuery]);

  useEffect(() => {
    if (!data?.inSyndicate || tab !== "roster" || !canManage) return;
    let cancelled = false;
    const q = inviteNick.trim();
    if (q.length < 1) {
      setInviteHits([]);
      setInviteSearchBusy(false);
      return () => {
        cancelled = true;
      };
    }
    const handle = window.setTimeout(() => {
      setInviteSearchBusy(true);
      void searchUserFaces(q)
        .then((res) => {
          if (cancelled) return;
          setInviteHits(
            res.results
              .filter((h) => h.kind === "player")
              .map((h) => ({ nick: h.nick, id: h.id })),
          );
        })
        .catch(() => {
          if (cancelled) return;
          setInviteHits([]);
        })
        .finally(() => {
          if (!cancelled) setInviteSearchBusy(false);
        });
    }, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [data?.inSyndicate, tab, inviteNick, canManage]);

  const phase = resolveLoadPhase({
    loading,
    error,
    settled: data != null,
    isEmpty: false,
  });

  return (
    <section
      className={styles.shell}
      data-app="syndicatecoordinator"
      aria-label="Syndicate Coordinator"
    >
      <header className={styles.masthead}>
        <button
          type="button"
          className={styles.exit}
          onClick={onClose}
          aria-label="Close Syndicate Coordinator"
        >
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path
              fill="currentColor"
              d="M3.2 2.1 8 6.9l4.8-4.8 1.1 1.1L9.1 8l4.8 4.8-1.1 1.1L8 9.1l-4.8 4.8-1.1-1.1L6.9 8 2.1 3.2l1.1-1.1Z"
            />
          </svg>
        </button>
        <div className={styles.crestBlock}>
          <CrestMark />
          <div className={styles.titles}>
            <h1 className={styles.brand}>Syndicate Coordinator</h1>
            <p className={styles.sigilLine}>
              {syn
                ? `${syn.name} · node ${syn.memberCount}/${data?.constants.maxMembers ?? 20}`
                : "Three hoods · one node"}
            </p>
          </div>
        </div>
        {data ? (
          <div className={styles.walletChip}>
            <span className={styles.walletLabel}>Wallet</span>
            <span className={styles.walletValue}>
              {formatMoney(data.money)}
            </span>
          </div>
        ) : null}
      </header>

      {data?.inSyndicate ? (
        <nav className={styles.rail} aria-label="Syndicate chambers">
          {RAIL.map((t) => (
            <button
              key={t.id}
              type="button"
              className={styles.railBtn}
              data-active={tab === t.id}
              aria-current={tab === t.id ? "page" : undefined}
              onClick={() => setTab(t.id)}
            >
              {t.code} {t.label}
            </button>
          ))}
        </nav>
      ) : null}

      <div className={styles.chamber}>
        {phase === "loading" ? (
          <LoadingBlock label="Linking crest…" />
        ) : null}

        {error ? (
          <p className={styles.alert} role="alert">
            {error}
          </p>
        ) : null}

        {data && !data.installed ? (
          <div className={styles.voidBox}>
            Buy Syndicate Coordinator in the Store (
            {formatMoney(data.constants.price)} money) to open the chamber.
          </div>
        ) : null}

        {data?.installed && !data.inSyndicate ? (
          <GatePanel
            data={data}
            busy={busy}
            createName={createName}
            setCreateName={setCreateName}
            syndicateQuery={syndicateQuery}
            setSyndicateQuery={setSyndicateQuery}
            syndicateHits={syndicateHits}
            syndicateSearchBusy={syndicateSearchBusy}
            onCreate={() =>
              void run(async () => {
                await createSyndicate(createName.trim());
                setCreateName("");
              })
            }
            onAccept={(id) =>
              void run(async () => {
                await acceptSyndicateInvite(id);
              })
            }
            onDecline={(id) =>
              void run(async () => {
                await declineSyndicateInvite(id);
              })
            }
            onRequestJoin={(id) =>
              void run(async () => {
                await requestSyndicateJoin(id);
                setSyndicateQuery("");
                setSyndicateHits([]);
              })
            }
            onCancelJoinRequest={(id) =>
              void run(async () => {
                await cancelSyndicateJoinRequest(id);
              })
            }
          />
        ) : null}

        {data?.installed && syn ? (
          <>
            {tab === "roster" ? (
              <SealChamber
                data={data}
                busy={busy}
                inviteNick={inviteNick}
                setInviteNick={setInviteNick}
                inviteHits={inviteHits}
                inviteSearchBusy={inviteSearchBusy}
                canManage={Boolean(canManage)}
                isLeader={Boolean(isLeader)}
                onInvite={(nick) =>
                  void run(async () => {
                    await inviteToSyndicate(nick.trim());
                    setInviteNick("");
                    setInviteHits([]);
                  })
                }
                onAcceptJoin={(id) =>
                  void run(async () => {
                    await acceptSyndicateJoinRequest(id);
                  })
                }
                onDeclineJoin={(id) =>
                  void run(async () => {
                    await declineSyndicateJoinRequest(id);
                  })
                }
                onKick={(id) =>
                  void run(async () => {
                    await kickSyndicateMember(id);
                  })
                }
                onSetVice={(id) =>
                  void run(async () => {
                    await setSyndicateVice(id);
                  })
                }
                onClearVice={() =>
                  void run(async () => {
                    await setSyndicateVice(null);
                  })
                }
                onTransfer={(id) =>
                  void run(async () => {
                    await transferSyndicateLeadership(id);
                  })
                }
                onLeave={() =>
                  void run(async () => {
                    await leaveSyndicate();
                  })
                }
                onDissolve={() =>
                  void run(async () => {
                    await dissolveSyndicate();
                  })
                }
                onMute={(id) =>
                  void run(async () => {
                    await muteSyndicateChatMember(id);
                  })
                }
                onUnmute={(id) =>
                  void run(async () => {
                    await unmuteSyndicateChatMember(id);
                  })
                }
              />
            ) : null}

            {tab === "attacks" ? (
              <OpsChamber
                attacks={attacks}
                busy={busy}
                canManage={Boolean(canManage)}
                attackKind={attackKind}
                setAttackKind={setAttackKind}
                attackHack={attackHack}
                setAttackHack={setAttackHack}
                hackOptions={hackOptions}
                targetQuery={targetQuery}
                setTargetQuery={setTargetQuery}
                targetHits={targetHits}
                targetSearchBusy={targetSearchBusy}
                selectedTarget={selectedTarget}
                setSelectedTarget={setSelectedTarget}
                onCreate={() => {
                  if (!selectedTarget) {
                    setError("Select a target on the ops table");
                    return;
                  }
                  void run(async () => {
                    await createSyndicateAttack({
                      targetKind: attackKind,
                      targetId: selectedTarget.id,
                      hackType: attackHack,
                    });
                    setSelectedTarget(null);
                    setTargetHits([]);
                    setTargetQuery("");
                  });
                }}
                onJoin={(id) =>
                  void run(async () => {
                    await joinSyndicateAttack(id);
                  })
                }
                onLeave={(id) =>
                  void run(async () => {
                    await leaveSyndicateAttack(id);
                  })
                }
                onCancel={(id) =>
                  void run(async () => {
                    await cancelSyndicateAttack(id);
                  })
                }
              />
            ) : null}

            {tab === "vault" ? (
              <VaultChamber
                data={data}
                busy={busy}
                isLeader={Boolean(isLeader)}
                depositAmount={depositAmount}
                setDepositAmount={setDepositAmount}
                onDeposit={() => {
                  const amount = Number(depositAmount);
                  if (!Number.isInteger(amount) || amount < 1) {
                    setError("Enter a whole money amount");
                    return;
                  }
                  void run(async () => {
                    await depositToSyndicateVault(amount);
                    setDepositAmount("");
                  });
                }}
                onLootShare={(pct) =>
                  void run(async () => {
                    await setSyndicateVaultLootShare(pct);
                  })
                }
                onSell={(subjectKind, subjectId, qty) =>
                  void run(async () => {
                    await sellSyndicateInventory({
                      subjectKind,
                      subjectId,
                      qty,
                    });
                  })
                }
              />
            ) : null}

            {tab === "upgrades" ? (
              <BoardChamber
                data={data}
                busy={busy}
                isLeader={Boolean(isLeader)}
                onBuy={(id) =>
                  void run(async () => {
                    await buySyndicateUpgrade(id);
                  })
                }
              />
            ) : null}

            {tab === "chat" ? (
              <CipherChamber
                messages={chat}
                historyLimit={chatHistoryLimit}
                mutedUntil={chatMutedUntil}
                draft={chatDraft}
                setDraft={setChatDraft}
                busy={busy}
                onSend={() => {
                  const body = chatDraft.trim();
                  if (!body) return;
                  void run(async () => {
                    await sendSyndicateChat(body);
                    setChatDraft("");
                  });
                }}
                onReport={(messageId, reason) =>
                  void run(async () => {
                    await reportSyndicateChatMessage({ messageId, reason });
                  })
                }
              />
            ) : null}
          </>
        ) : null}
      </div>
    </section>
  );
}

function GatePanel({
  data,
  busy,
  createName,
  setCreateName,
  syndicateQuery,
  setSyndicateQuery,
  syndicateHits,
  syndicateSearchBusy,
  onCreate,
  onAccept,
  onDecline,
  onRequestJoin,
  onCancelJoinRequest,
}: {
  data: SyndicateStatusResponse;
  busy: boolean;
  createName: string;
  setCreateName: (v: string) => void;
  syndicateQuery: string;
  setSyndicateQuery: (v: string) => void;
  syndicateHits: Array<{ id: string; name: string; memberCount: number }>;
  syndicateSearchBusy: boolean;
  onCreate: () => void;
  onAccept: (id: string) => void;
  onDecline: (id: string) => void;
  onRequestJoin: (syndicateId: string) => void;
  onCancelJoinRequest: (requestId: string) => void;
}) {
  const createCost = data.constants.createCost;
  const canAffordCreate = data.money >= createCost;
  return (
    <>
      <div className={styles.sectionMark}>
        <h2>Gate</h2>
        <span>NO ACTIVE SEAL</span>
      </div>
      <p className={styles.lead}>
        Found a syndicate for {formatMoney(createCost)} money, search active
        crews to request entry, or accept a pending invite. After leaving or
        expulsion, rejoin is locked for{" "}
        {Math.round(data.constants.leaveCooldownMs / 3_600_000)} hours.
      </p>

      {data.cooldownUntil ? (
        <p className={styles.notice}>
          Cooldown until {formatWhen(data.cooldownUntil)}.
        </p>
      ) : null}

      {data.pendingInvite ? (
        <div className={styles.opsRow}>
          <div className={styles.opsHead}>
            <h3 className={styles.opsTitle}>
              {data.pendingInvite.syndicateName}
            </h3>
            <span className={styles.opsStatus}>Invite</span>
          </div>
          <p className={styles.opsMeta}>
            From @{data.pendingInvite.invitedByNick} · expires{" "}
            {formatWhen(data.pendingInvite.expiresAt)}
          </p>
          <div className={styles.actionLinks}>
            <button
              type="button"
              className={styles.primary}
              disabled={busy}
              onClick={() => onAccept(data.pendingInvite!.id)}
            >
              <BusyLabel busy={busy} idle="Accept" pending="…" />
            </button>
            <button
              type="button"
              className={styles.ghost}
              disabled={busy}
              onClick={() => onDecline(data.pendingInvite!.id)}
            >
              Decline
            </button>
          </div>
        </div>
      ) : null}

      {data.pendingJoinRequest ? (
        <div className={styles.opsRow}>
          <div className={styles.opsHead}>
            <h3 className={styles.opsTitle}>
              {data.pendingJoinRequest.syndicateName}
            </h3>
            <span className={styles.opsStatus}>Pending</span>
          </div>
          <p className={styles.opsMeta}>
            Join request pending · expires{" "}
            {formatWhen(data.pendingJoinRequest.expiresAt)}
          </p>
          <div className={styles.actionLinks}>
            <button
              type="button"
              className={styles.ghost}
              disabled={busy}
              onClick={() => onCancelJoinRequest(data.pendingJoinRequest!.id)}
            >
              Cancel request
            </button>
          </div>
        </div>
      ) : null}

      <div className={styles.sectionMark}>
        <h2>Find crew</h2>
        <span>JOIN</span>
      </div>
      <div className={styles.formLine}>
        <input
          className={styles.field}
          value={syndicateQuery}
          onChange={(e) => setSyndicateQuery(e.target.value)}
          placeholder="Search syndicate name"
          aria-label="Search syndicate name"
          disabled={Boolean(data.cooldownUntil)}
        />
      </div>
      {syndicateSearchBusy ? (
        <p className={styles.notice}>Searching…</p>
      ) : null}
      {syndicateHits.length > 0 ? (
        <table className={styles.sealBoard}>
          <thead>
            <tr>
              <th scope="col">Syndicate</th>
              <th scope="col">Members</th>
              <th scope="col">Ask</th>
            </tr>
          </thead>
          <tbody>
            {syndicateHits.map((hit) => (
              <tr key={hit.id}>
                <td>{hit.name}</td>
                <td>
                  {hit.memberCount}/{data.constants.maxMembers}
                </td>
                <td>
                  <button
                    type="button"
                    className={styles.linkish}
                    disabled={
                      busy ||
                      Boolean(data.cooldownUntil) ||
                      hit.memberCount >= data.constants.maxMembers ||
                      data.pendingJoinRequest?.syndicateId === hit.id
                    }
                    onClick={() => onRequestJoin(hit.id)}
                  >
                    Request
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      <div className={styles.sectionMark}>
        <h2>Forge seal</h2>
        <span>NEW NODE</span>
      </div>
      <p className={styles.opsMeta}>
        Costs {formatMoney(createCost)} from your wallet.
      </p>
      <div className={styles.formLine}>
        <input
          className={styles.field}
          value={createName}
          onChange={(e) => setCreateName(e.target.value)}
          placeholder="Syndicate name"
          maxLength={32}
          aria-label="Syndicate name"
        />
        <button
          type="button"
          className={styles.primary}
          disabled={
            busy ||
            createName.trim().length < 3 ||
            Boolean(data.cooldownUntil) ||
            !canAffordCreate
          }
          onClick={onCreate}
        >
          <BusyLabel
            busy={busy}
            idle={`Create (${formatMoney(createCost)})`}
            pending="Forging…"
          />
        </button>
      </div>
    </>
  );
}

function SealChamber({
  data,
  busy,
  inviteNick,
  setInviteNick,
  inviteHits,
  inviteSearchBusy,
  canManage,
  isLeader,
  onInvite,
  onAcceptJoin,
  onDeclineJoin,
  onKick,
  onSetVice,
  onClearVice,
  onTransfer,
  onLeave,
  onDissolve,
  onMute,
  onUnmute,
}: {
  data: SyndicateStatusResponse;
  busy: boolean;
  inviteNick: string;
  setInviteNick: (v: string) => void;
  inviteHits: Array<{ nick: string; id: string }>;
  inviteSearchBusy: boolean;
  canManage: boolean;
  isLeader: boolean;
  onInvite: (nick: string) => void;
  onAcceptJoin: (requestId: string) => void;
  onDeclineJoin: (requestId: string) => void;
  onKick: (accountId: string) => void;
  onSetVice: (accountId: string) => void;
  onClearVice: () => void;
  onTransfer: (accountId: string) => void;
  onLeave: () => void;
  onDissolve: () => void;
  onMute: (accountId: string) => void;
  onUnmute: (accountId: string) => void;
}) {
  const syn = data.syndicate!;
  return (
    <>
      <div className={styles.sectionMark}>
        <h2>Seal board</h2>
        <span>ROSTER LINK</span>
      </div>
      <dl className={styles.nodeStrip}>
        <div className={styles.nodeCell}>
          <dt>Your role</dt>
          <dd className={roleClass(syn.myRole)}>{roleLabel(syn.myRole)}</dd>
        </div>
        <div className={styles.nodeCell}>
          <dt>Vault</dt>
          <dd>{formatMoney(syn.vaultMoney)}</dd>
        </div>
        <div className={styles.nodeCell}>
          <dt>Loot share</dt>
          <dd>{syn.vaultLootSharePct}%</dd>
        </div>
      </dl>

      {canManage ? (
        <>
          <div className={styles.sectionMark}>
            <h2>Invite</h2>
            <span>LIVE SEARCH</span>
          </div>
          <div className={styles.formLine}>
            <input
              className={styles.field}
              value={inviteNick}
              onChange={(e) => setInviteNick(e.target.value)}
              placeholder="Part of a UserFaces nick"
              aria-label="Invite nick search"
            />
            <button
              type="button"
              className={styles.primary}
              disabled={busy || !inviteNick.trim()}
              onClick={() => onInvite(inviteNick)}
            >
              Invite
            </button>
          </div>
          {inviteSearchBusy ? (
            <p className={styles.notice}>Searching…</p>
          ) : null}
          {inviteHits.length > 0 ? (
            <table className={styles.sealBoard}>
              <thead>
                <tr>
                  <th scope="col">Player</th>
                  <th scope="col">Invite</th>
                </tr>
              </thead>
              <tbody>
                {inviteHits.map((hit) => (
                  <tr key={hit.id}>
                    <td>
                      <PlayerName nick={hit.nick} />
                    </td>
                    <td>
                      <button
                        type="button"
                        className={styles.linkish}
                        disabled={busy}
                        onClick={() => onInvite(hit.nick)}
                      >
                        Invite
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </>
      ) : null}

      <table className={styles.sealBoard}>
        <thead>
          <tr>
            <th scope="col">Nick</th>
            <th scope="col">Role</th>
            <th scope="col">Joined</th>
            <th scope="col">Link</th>
          </tr>
        </thead>
        <tbody>
          {syn.members.map((m) => (
            <tr key={m.accountId}>
              <td>
                {m.nick ? (
                  <PlayerName nick={m.nick} />
                ) : (
                  m.accountId.slice(0, 8)
                )}
              </td>
              <td className={roleClass(m.role)}>{roleLabel(m.role)}</td>
              <td className={styles.mono}>{formatWhen(m.joinedAt)}</td>
              <td>
                <div className={styles.actionLinks}>
                  {canManage && m.role !== "leader" ? (
                    <button
                      type="button"
                      className={styles.linkDanger}
                      disabled={busy}
                      onClick={() => onKick(m.accountId)}
                    >
                      Kick
                    </button>
                  ) : null}
                  {isLeader && m.role === "member" ? (
                    <button
                      type="button"
                      className={styles.linkish}
                      disabled={busy}
                      onClick={() => onSetVice(m.accountId)}
                    >
                      Vice
                    </button>
                  ) : null}
                  {isLeader && m.role === "vice" ? (
                    <button
                      type="button"
                      className={styles.linkish}
                      disabled={busy}
                      onClick={onClearVice}
                    >
                      Clear vice
                    </button>
                  ) : null}
                  {isLeader && m.role !== "leader" ? (
                    <button
                      type="button"
                      className={styles.linkish}
                      disabled={busy}
                      onClick={() => onTransfer(m.accountId)}
                    >
                      Pass lead
                    </button>
                  ) : null}
                  {isLeader && m.role !== "leader" ? (
                    <>
                      <button
                        type="button"
                        className={styles.linkish}
                        disabled={busy}
                        onClick={() => onMute(m.accountId)}
                      >
                        Mute
                      </button>
                      <button
                        type="button"
                        className={styles.linkish}
                        disabled={busy}
                        onClick={() => onUnmute(m.accountId)}
                      >
                        Unmute
                      </button>
                    </>
                  ) : null}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {syn.invites.length > 0 ? (
        <>
          <div className={styles.sectionMark}>
            <h2>Open invites</h2>
            <span>PENDING</span>
          </div>
          <table className={styles.sealBoard}>
            <thead>
              <tr>
                <th scope="col">Invitee</th>
                <th scope="col">By</th>
                <th scope="col">Expires</th>
              </tr>
            </thead>
            <tbody>
              {syn.invites.map((inv) => (
                <tr key={inv.id}>
                  <td>
                    <PlayerName nick={inv.inviteeNick} />
                  </td>
                  <td>
                    <PlayerName nick={inv.invitedByNick} />
                  </td>
                  <td className={styles.mono}>{formatWhen(inv.expiresAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}

      {canManage && syn.joinRequests.length > 0 ? (
        <>
          <div className={styles.sectionMark}>
            <h2>Join requests</h2>
            <span>INBOX</span>
          </div>
          <table className={styles.sealBoard}>
            <thead>
              <tr>
                <th scope="col">Applicant</th>
                <th scope="col">Expires</th>
                <th scope="col">Decide</th>
              </tr>
            </thead>
            <tbody>
              {syn.joinRequests.map((req) => (
                <tr key={req.id}>
                  <td>
                    <PlayerName nick={req.applicantNick} />
                  </td>
                  <td className={styles.mono}>{formatWhen(req.expiresAt)}</td>
                  <td>
                    <div className={styles.actionLinks}>
                      <button
                        type="button"
                        className={styles.linkish}
                        disabled={busy}
                        onClick={() => onAcceptJoin(req.id)}
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        className={styles.linkDanger}
                        disabled={busy}
                        onClick={() => onDeclineJoin(req.id)}
                      >
                        Decline
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}

      <div className={styles.footActions}>
        <button
          type="button"
          className={styles.ghost}
          disabled={busy}
          onClick={onLeave}
        >
          Leave node
        </button>
        {isLeader ? (
          <button
            type="button"
            className={styles.danger}
            disabled={busy}
            onClick={onDissolve}
          >
            Dissolve seal
          </button>
        ) : null}
      </div>
    </>
  );
}

function OpsChamber({
  attacks,
  busy,
  canManage,
  attackKind,
  setAttackKind,
  attackHack,
  setAttackHack,
  hackOptions,
  targetQuery,
  setTargetQuery,
  targetHits,
  targetSearchBusy,
  selectedTarget,
  setSelectedTarget,
  onCreate,
  onJoin,
  onLeave,
  onCancel,
}: {
  attacks: SyndicateGroupAttackView[];
  busy: boolean;
  canManage: boolean;
  attackKind: SyndicateGroupAttackTargetKind;
  setAttackKind: (v: SyndicateGroupAttackTargetKind) => void;
  attackHack: SyndicateGroupAttackHackType;
  setAttackHack: (v: SyndicateGroupAttackHackType) => void;
  hackOptions: SyndicateGroupAttackHackType[];
  targetQuery: string;
  setTargetQuery: (v: string) => void;
  targetHits: Array<{ id: string; label: string }>;
  targetSearchBusy: boolean;
  selectedTarget: { id: string; label: string } | null;
  setSelectedTarget: (v: { id: string; label: string } | null) => void;
  onCreate: () => void;
  onJoin: (id: string) => void;
  onLeave: (id: string) => void;
  onCancel: (id: string) => void;
}) {
  // CHOICE: cancelled ops are omitted from the list (server also filters).
  const visible = attacks.filter((a) => a.status !== "cancelled");
  const activeOps = visible.filter((a) => ACTIVE_OPS_STATUSES.has(a.status));
  const concludedOps = visible.filter((a) =>
    CONCLUDED_OPS_STATUSES.has(a.status),
  );

  return (
    <>
      <div className={styles.sectionMark}>
        <h2>Ops table</h2>
        <span>GROUP ATTACK</span>
      </div>
      <p className={styles.lead}>
        Fill slots, then preparation locks the snapshot for 24 hours. Company
        or nation only.
      </p>

      {canManage ? (
        <>
          <div className={styles.formLine}>
            <select
              className={styles.select}
              value={attackKind}
              onChange={(e) => {
                setAttackKind(e.target.value as SyndicateGroupAttackTargetKind);
                setSelectedTarget(null);
                setTargetQuery("");
              }}
              aria-label="Target kind"
            >
              <option value="company">Company</option>
              <option value="state">Nation</option>
            </select>
            <select
              className={styles.select}
              value={attackHack}
              onChange={(e) =>
                setAttackHack(e.target.value as SyndicateGroupAttackHackType)
              }
              aria-label="Hack type"
            >
              {hackOptions.map((h) => (
                <option key={h} value={h}>
                  {h.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </div>
          {attackHack === "scam" ? (
            <p className={styles.lead}>
              Group Scam uses the shared data on this target. The take follows
              the same rules as a Scam in H4CK and comes out of the money of a
              player company or a nation.
            </p>
          ) : null}
          <div className={styles.formLine}>
            <input
              className={styles.field}
              value={targetQuery}
              onChange={(e) => {
                setTargetQuery(e.target.value);
                setSelectedTarget(null);
              }}
              placeholder={
                attackKind === "company"
                  ? "Type part of a company name"
                  : "Filter nations (optional)"
              }
              aria-label="Search target"
            />
            <button
              type="button"
              className={styles.primary}
              disabled={busy || !selectedTarget}
              onClick={onCreate}
            >
              Open ops
            </button>
          </div>
          {targetSearchBusy ? (
            <p className={styles.notice}>Searching targets…</p>
          ) : null}
          {selectedTarget ? (
            <p className={styles.notice}>
              Locked target: {selectedTarget.label}
            </p>
          ) : null}
          {targetHits.length > 0 ? (
            <table className={styles.sealBoard}>
              <thead>
                <tr>
                  <th scope="col">Target</th>
                  <th scope="col">Pick</th>
                </tr>
              </thead>
              <tbody>
                {targetHits.map((t) => (
                  <tr key={t.id}>
                    <td>{t.label}</td>
                    <td>
                      <button
                        type="button"
                        className={styles.linkish}
                        onClick={() => setSelectedTarget(t)}
                      >
                        {selectedTarget?.id === t.id ? "Selected" : "Select"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </>
      ) : (
        <p className={styles.lead}>
          Leader or Vice opens ops. Join while status is recruiting.
        </p>
      )}

      <div className={styles.opsSections}>
        <section className={styles.opsSection} aria-labelledby="ops-active">
          <div className={styles.opsSectionHead}>
            <h3 id="ops-active" className={styles.opsSectionTitle}>
              Active ops
            </h3>
            <span className={styles.opsSectionTag}>LIVE</span>
          </div>
          <p className={styles.opsSectionLead}>
            Recruiting, preparing, and running strikes.
          </p>
          <div className={styles.opsTable}>
            {activeOps.length === 0 ? (
              <div className={styles.voidBox}>No active ops.</div>
            ) : (
              activeOps.map((a) => (
                <OpsAttackCard
                  key={a.id}
                  attack={a}
                  busy={busy}
                  canManage={canManage}
                  onJoin={onJoin}
                  onLeave={onLeave}
                  onCancel={onCancel}
                />
              ))
            )}
          </div>
        </section>

        <section className={styles.opsSection} aria-labelledby="ops-done">
          <div className={styles.opsSectionHead}>
            <h3 id="ops-done" className={styles.opsSectionTitle}>
              Concluded ops
            </h3>
            <span className={styles.opsSectionTag}>ARCHIVE</span>
          </div>
          <p className={styles.opsSectionLead}>
            Completed and failed strikes. Cancelled ops stay off this list.
          </p>
          <div className={styles.opsTable}>
            {concludedOps.length === 0 ? (
              <div className={styles.voidBox}>No concluded ops yet.</div>
            ) : (
              concludedOps.map((a) => (
                <OpsAttackCard
                  key={a.id}
                  attack={a}
                  busy={busy}
                  canManage={canManage}
                  onJoin={onJoin}
                  onLeave={onLeave}
                  onCancel={onCancel}
                />
              ))
            )}
          </div>
        </section>
      </div>
    </>
  );
}

/**
 * One group-attack row. Preparing keeps Hex Chamber charge; running shows a
 * hack-type strike animation with a live countdown to endsAt.
 */
function OpsAttackCard({
  attack: a,
  busy,
  canManage,
  onJoin,
  onLeave,
  onCancel,
}: {
  attack: SyndicateGroupAttackView;
  busy: boolean;
  canManage: boolean;
  onJoin: (id: string) => void;
  onLeave: (id: string) => void;
  onCancel: (id: string) => void;
}) {
  const preparing = a.status === "preparing";
  const running = a.status === "running";
  const progress = usePrepChargeProgress(
    a.prepStartedAt,
    a.prepEndsAt,
    preparing,
  );
  const run = useRunCountdown(a.startedAt, a.endsAt, running);
  const phase = prepChargePhase(progress);
  const pulseMs = Math.round(2800 - 2200 * progress);
  const pct = Math.round(progress * 100);
  const runPct = Math.round(run.progress * 100);
  const hackLabel = HACK_TYPE_LABELS[a.hackType] ?? a.hackType;
  const lootLine = formatGroupLootSummary(a);
  const rowClass = [
    styles.opsRow,
    preparing ? styles.opsRowPreparing : "",
    running ? styles.opsRowRunning : "",
  ]
    .filter(Boolean)
    .join(" ");

  const rowStyle: CSSProperties | undefined = preparing
    ? ({
        ["--prep-progress" as string]: String(progress),
        ["--prep-pulse-ms" as string]: `${pulseMs}ms`,
      } as CSSProperties)
    : running
      ? ({
          ["--run-progress" as string]: String(run.progress),
        } as CSSProperties)
      : undefined;

  return (
    <article
      className={rowClass}
      data-prep-phase={preparing ? phase : undefined}
      data-hack-type={running || a.status === "succeeded" ? a.hackType : undefined}
      data-ops-status={a.status}
      style={rowStyle}
    >
      {preparing ? (
        <div
          className={styles.prepCharge}
          aria-hidden="true"
          data-prep-phase={phase}
        >
          <div className={styles.prepChargeRail}>
            <div
              className={styles.prepChargeFill}
              style={{ width: `${pct}%` }}
            />
            <div className={styles.prepChargeSweep} />
          </div>
          <div className={styles.prepChargeNodes}>
            {[0, 1, 2, 3, 4].map((i) => (
              <span
                key={i}
                className={styles.prepNode}
                data-lit={progress >= (i + 1) / 5 ? "true" : "false"}
              />
            ))}
          </div>
          <p className={styles.prepChargeLabel}>
            {phase === "launch"
              ? "Launch imminent"
              : phase === "arm"
                ? "Strike arming"
                : phase === "sync"
                  ? "Signal sync"
                  : "Charge warming"}
            {" · "}
            {pct}%
          </p>
        </div>
      ) : null}
      {running ? (
        <div
          className={styles.runStrike}
          aria-hidden="true"
          data-hack-type={a.hackType}
        >
          <div className={styles.runStrikeViz}>
            <span className={styles.runStrikeBeam} />
            <span className={styles.runStrikeBeam} />
            <span className={styles.runStrikeBeam} />
            <span className={styles.runStrikeCore} />
          </div>
          <div className={styles.runStrikeRail}>
            <div
              className={styles.runStrikeFill}
              style={{ width: `${runPct}%` }}
            />
          </div>
          <p className={styles.runStrikeLabel}>
            {RUN_STRIKE_LABELS[a.hackType] ?? "Strike running"}
            {" · "}
            {formatCountdownMs(run.remainingMs)} left
          </p>
        </div>
      ) : null}
      <div className={styles.opsHead}>
        <h3 className={styles.opsTitle}>{a.targetLabel}</h3>
        <span className={styles.opsStatus}>{a.status}</span>
      </div>
      <p className={styles.opsMeta}>
        {hackLabel} · {a.slotsFilled}/{a.slotCapacity} · {a.targetKind}
        {a.groupSuccessChance != null
          ? ` · group success ${Math.round(a.groupSuccessChance * 100)}%`
          : ""}
        {a.groupDurationMin != null
          ? ` · group ETA ${formatGroupDurationMin(a.groupDurationMin)}`
          : ""}
        {a.prepEndsAt && preparing
          ? ` · prep ${formatWhen(a.prepEndsAt)}`
          : ""}
        {running
          ? ` · ${formatCountdownMs(run.remainingMs)} left`
          : a.endsAt && !running
            ? ` · ends ${formatWhen(a.endsAt)}`
            : ""}
      </p>
      {lootLine ? <p className={styles.opsLoot}>{lootLine}</p> : null}
      {a.slots.length > 0 ? (
        <div className={styles.slotGrid}>
          {a.slots.map((s) => (
            <div key={`${a.id}-${s.accountId}`} className={styles.slot}>
              {s.nick ? <PlayerName nick={s.nick} /> : "-"}
            </div>
          ))}
        </div>
      ) : null}
      <div className={styles.actionLinks}>
        {a.status === "recruiting" && !a.iAmJoined ? (
          <button
            type="button"
            className={styles.primary}
            disabled={busy}
            onClick={() => onJoin(a.id)}
          >
            Join slot
          </button>
        ) : null}
        {a.status === "recruiting" && a.iAmJoined ? (
          <button
            type="button"
            className={styles.ghost}
            disabled={busy}
            onClick={() => onLeave(a.id)}
          >
            Leave slot
          </button>
        ) : null}
        {canManage &&
        (a.status === "recruiting" || a.status === "preparing") ? (
          <button
            type="button"
            className={styles.danger}
            disabled={busy}
            onClick={() => onCancel(a.id)}
          >
            Cancel
          </button>
        ) : null}
      </div>
      {preparing ? (
        <span className={styles.srOnly}>
          Group strike preparation {pct} percent complete
          {a.prepEndsAt ? `, launches ${formatWhen(a.prepEndsAt)}` : ""}
        </span>
      ) : null}
      {running ? (
        <span className={styles.srOnly}>
          {hackLabel} strike in progress, {formatCountdownMs(run.remainingMs)}{" "}
          remaining
          {a.groupDurationMin != null
            ? `, planned duration ${formatGroupDurationMin(a.groupDurationMin)}`
            : ""}
        </span>
      ) : null}
    </article>
  );
}

function VaultChamber({
  data,
  busy,
  isLeader,
  depositAmount,
  setDepositAmount,
  onDeposit,
  onLootShare,
  onSell,
}: {
  data: SyndicateStatusResponse;
  busy: boolean;
  isLeader: boolean;
  depositAmount: string;
  setDepositAmount: (v: string) => void;
  onDeposit: () => void;
  onLootShare: (pct: SyndicateVaultLootShare) => void;
  onSell: (
    subjectKind: "npc" | "player" | "company" | "state",
    subjectId: string,
    qty: number,
  ) => void;
}) {
  const syn = data.syndicate!;
  return (
    <>
      <div className={styles.sectionMark}>
        <h2>Vault ledger</h2>
        <span>SHARED HOLD</span>
      </div>
      <dl className={styles.nodeStrip}>
        <div className={styles.nodeCell}>
          <dt>Balance</dt>
          <dd>{formatMoney(syn.vaultMoney)}</dd>
        </div>
        <div className={styles.nodeCell}>
          <dt>Loot cut</dt>
          <dd>{syn.vaultLootSharePct}%</dd>
        </div>
        <div className={styles.nodeCell}>
          <dt>Stacks</dt>
          <dd>{syn.dataInventory.length}</dd>
        </div>
      </dl>

      <p className={styles.lead}>
        Deposits stay with the node. No personal withdrawal.
      </p>
      <div className={styles.formLine}>
        <input
          className={styles.field}
          inputMode="numeric"
          value={depositAmount}
          onChange={(e) => setDepositAmount(e.target.value)}
          placeholder="Deposit amount"
          aria-label="Deposit amount"
        />
        <button
          type="button"
          className={styles.primary}
          disabled={busy}
          onClick={onDeposit}
        >
          Deposit
        </button>
      </div>

      {isLeader ? (
        <>
          <div className={styles.sectionMark}>
            <h2>Loot share</h2>
            <span>LEADER SET</span>
          </div>
          <div className={styles.lootPicks}>
            {SYNDICATE_VAULT_LOOT_SHARE_OPTIONS.map((pct) => (
              <button
                key={pct}
                type="button"
                className={styles.ghost}
                data-on={syn.vaultLootSharePct === pct}
                disabled={busy}
                onClick={() => onLootShare(pct)}
              >
                {pct}%
              </button>
            ))}
          </div>
        </>
      ) : null}

      <div className={styles.sectionMark}>
        <h2>Data stacks</h2>
        <span>GROUP LOOT</span>
      </div>
      {syn.dataInventory.length === 0 ? (
        <div className={styles.voidBox}>
          Empty. Group steal packets land here.
        </div>
      ) : (
        <table className={styles.ledger}>
          <thead>
            <tr>
              <th scope="col">Subject</th>
              <th scope="col">Kind</th>
              <th scope="col">Qty</th>
              <th scope="col">Sell</th>
            </tr>
          </thead>
          <tbody>
            {syn.dataInventory.map((stack) => (
              <tr key={`${stack.subjectKind}:${stack.subjectId}`}>
                <td>{stack.subjectLabel}</td>
                <td>{stack.subjectKind}</td>
                <td className={styles.mono}>{stack.qty}</td>
                <td>
                  {isLeader ? (
                    <button
                      type="button"
                      className={styles.linkish}
                      disabled={busy}
                      onClick={() =>
                        onSell(
                          stack.subjectKind as
                            | "npc"
                            | "player"
                            | "company"
                            | "state",
                          stack.subjectId,
                          stack.qty,
                        )
                      }
                    >
                      Sell NPC
                    </button>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

const STRIKE_IDS = new Set([
  "combined_odds",
  "combined_bandwidth",
  "shared_firewall",
  "heat_blanket",
  "rally_slot",
  "thread_pool",
]);

function BoardChamber({
  data,
  busy,
  isLeader,
  onBuy,
}: {
  data: SyndicateStatusResponse;
  busy: boolean;
  isLeader: boolean;
  onBuy: (id: SyndicateUpgradeId) => void;
}) {
  const syn = data.syndicate!;
  const strike = syn.upgrades.filter(
    (u) => !u.cosmetic && STRIKE_IDS.has(u.id),
  );
  const deals = syn.upgrades.filter(
    (u) => !u.cosmetic && !STRIKE_IDS.has(u.id),
  );
  const soft = syn.upgrades.filter((u) => u.cosmetic);

  function renderBoard(
    items: typeof syn.upgrades,
    kind: "strike" | "deal" | "soft",
  ) {
    return (
      <div className={styles.board}>
        {items.map((u) => (
          <div key={u.id} className={styles.boardItem}>
            <span
              className={styles.boardNode}
              data-kind={kind === "strike" ? undefined : kind}
              data-lit={u.level > 0}
              aria-hidden="true"
            />
            <div>
              <p className={styles.boardName}>{u.name}</p>
              <p className={styles.boardBlurb}>{u.blurb}</p>
            </div>
            <div className={styles.boardSide}>
              <div>
                Lv {u.level}/{u.maxLevel}
                {u.nextCost != null
                  ? ` · ${formatMoney(u.nextCost)}`
                  : " · max"}
              </div>
              {isLeader && u.nextCost != null ? (
                <button
                  type="button"
                  className={styles.primary}
                  disabled={busy || syn.vaultMoney < u.nextCost}
                  onClick={() => onBuy(u.id)}
                >
                  Buy
                </button>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <>
      <div className={styles.sectionMark}>
        <h2>Upgrade board</h2>
        <span>VAULT SPEND</span>
      </div>
      <p className={styles.lead}>
        Leader buys from vault. Discount lines stack with Accountant under{" "}
        {Math.round(data.constants.discountCap * 100)}%.
      </p>
      {!isLeader ? (
        <p className={styles.notice}>Only the leader can light new nodes.</p>
      ) : null}

      <div className={styles.sectionMark}>
        <h2>Strike nodes</h2>
        <span>HARD</span>
      </div>
      {renderBoard(strike, "strike")}

      <div className={styles.sectionMark}>
        <h2>Deal nodes</h2>
        <span>CUTS</span>
      </div>
      {renderBoard(deals, "deal")}

      <div className={styles.sectionMark}>
        <h2>Soft nodes</h2>
        <span>CHANNEL</span>
      </div>
      {renderBoard(soft, "soft")}
    </>
  );
}

function CipherChamber({
  messages,
  historyLimit,
  mutedUntil,
  draft,
  setDraft,
  busy,
  onSend,
  onReport,
}: {
  messages: SyndicateChatMessage[];
  historyLimit: number;
  mutedUntil: string | null;
  draft: string;
  setDraft: (v: string) => void;
  busy: boolean;
  onSend: () => void;
  onReport: (messageId: string, reason: ReportReason) => void;
}) {
  return (
    <>
      <div className={styles.sectionMark}>
        <h2>Cipher channel</h2>
        <span>KEEP {historyLimit}</span>
      </div>
      {mutedUntil ? (
        <p className={styles.notice}>
          Muted until {formatWhen(mutedUntil)}.
        </p>
      ) : null}

      <div className={styles.cipher} aria-live="polite">
        {messages.length === 0 ? (
          <div className={styles.voidBox} style={{ margin: 16 }}>
            Channel quiet.
          </div>
        ) : (
          messages.map((m) => (
            <ChatMessageLine
              key={m.id}
              nick={m.senderNick}
              avatarUrl={m.senderAvatarUrl}
              createdAt={m.createdAt}
              tone="syndicate"
              trailing={
                <button
                  type="button"
                  className={styles.linkish}
                  disabled={busy}
                  onClick={() => onReport(m.id, REPORT_REASONS[0]!)}
                >
                  Report
                </button>
              }
            >
              {m.body}
            </ChatMessageLine>
          ))
        )}
      </div>

      <div className={styles.compose}>
        <input
          className={styles.field}
          value={draft}
          onChange={(e) =>
            setDraft(e.target.value.slice(0, SYNDICATE_CHAT_MESSAGE_MAX))
          }
          placeholder={mutedUntil ? "Muted" : "Transmit"}
          disabled={Boolean(mutedUntil)}
          aria-label="Chat message"
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              onSend();
            }
          }}
        />
        <button
          type="button"
          className={styles.primary}
          disabled={busy || Boolean(mutedUntil) || !draft.trim()}
          onClick={onSend}
        >
          Send
        </button>
      </div>
    </>
  );
}

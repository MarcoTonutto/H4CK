import { useEffect, useState } from "react";
import { playerAvatarUrl, type AuthUserPublic } from "@h4ck/shared";
import { StatusBar } from "../components/StatusBar";
import {
  MessagesBell,
  NotificationBell,
} from "../components/NotificationCenter";
import {
  ActivateForm,
  ActiveAgentStatus,
  AgentWorkingLane,
  StopConfirmModal,
} from "./AiAgents";
import type { AiAgentView, HackJobView } from "@h4ck/shared";
import styles from "./AiAgents.module.css";

const smokeUser: AuthUserPublic = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "turbo@example.com",
  createdAt: "2026-01-01T00:00:00.000Z",
  isAdmin: false,
};

function idleAgent(): AiAgentView {
  return {
    id: "smoke-idle",
    slotIndex: 1,
    status: "idle",
    action: null,
    riskBand: null,
    durationDays: null,
    prepaidCost: null,
    runStartedAt: null,
    runEndsAt: null,
    stopReason: null,
    activeJob: null,
    pendingScamTargetLabel: null,
    runLootEvents: 0,
    history: [],
    notificationsEnabled: false,
    dataYieldLevel: 1,
    stealQtyMin: 14,
    stealQtyMax: 27,
    nextDataYieldCost: 9_000,
    nextDataYieldCostNow: 9_000,
  };
}

function activeAgent(): AiAgentView {
  const now = Date.now();
  const job: HackJobView = {
    id: "smoke-active-job",
    hackType: "steal_data",
    targetKind: "npc",
    targetId: "smoke-npc",
    targetLabel: "CafeWiFi_NPC",
    status: "running",
    startedAt: new Date(now - 60_000).toISOString(),
    endsAt: new Date(now + 3_600_000).toISOString(),
    completedAt: null,
    successChance: 0.71,
    result: null,
    missionId: null,
    agentId: "smoke-active",
    heatScale: 1,
  };
  return {
    id: "smoke-active",
    slotIndex: 2,
    status: "active",
    action: "steal",
    riskBand: "mid",
    durationDays: 7,
    prepaidCost: 12_000,
    runStartedAt: new Date(now - 86_400_000).toISOString(),
    runEndsAt: new Date(now + 6 * 86_400_000).toISOString(),
    stopReason: null,
    activeJob: job,
    pendingScamTargetLabel: null,
    runLootEvents: 4,
    history: [],
    notificationsEnabled: false,
    dataYieldLevel: 1,
    stealQtyMin: 14,
    stealQtyMax: 27,
    nextDataYieldCost: 9_000,
    nextDataYieldCostNow: 9_000,
  };
}

/**
 * DEV-only: `?smoke=mobile-shell`
 * Status bar + AI Agents idle/active cards for mobile layout checks.
 * Opens the stop-confirm overlay after scroll when `?stopModal=1`.
 */
export function MobileShellSmoke() {
  const nick = "Turbo";
  const idle = idleAgent();
  const active = activeAgent();
  const [stopOpen, setStopOpen] = useState(false);
  const forceStopModal =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("stopModal") === "1";

  useEffect(() => {
    if (!forceStopModal) return;
    const id = window.requestAnimationFrame(() => {
      const shell = document.querySelector<HTMLElement>('[data-app="aiagents"]');
      if (shell) {
        shell.scrollTop = Math.max(240, shell.scrollHeight - shell.clientHeight);
      }
      setStopOpen(true);
    });
    return () => window.cancelAnimationFrame(id);
  }, [forceStopModal]);

  return (
    <div
      style={{
        height: "100dvh",
        display: "flex",
        flexDirection: "column",
        background: "#0b1220",
        overflow: "hidden",
      }}
      data-smoke="mobile-shell"
    >
      <StatusBar
        clockLabel="12:34"
        clockSynced
        user={smokeUser}
        profileNick={nick}
        profileAvatarUrl={playerAvatarUrl(nick)}
        trailingStart={
          <>
            <MessagesBell
              unreadCount={2}
              open={false}
              onToggle={() => undefined}
              items={[]}
              onSelect={() => undefined}
              onMarkAllRead={() => undefined}
              loading={false}
              settled
              markAllBusy={false}
            />
            <NotificationBell
              unreadCount={1}
              open={false}
              onToggle={() => undefined}
              items={[]}
              onSelect={() => undefined}
              onMarkAllRead={() => undefined}
              loading={false}
              settled
              markAllBusy={false}
            />
          </>
        }
      />

      <div
        className={styles.shell}
        style={{
          position: "relative",
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
        }}
        data-app="aiagents"
      >
        <header className={styles.header}>
          <button type="button" className={styles.home} aria-label="Home">
            ←
          </button>
          <div className={styles.brandBlock}>
            <p className={styles.brand}>DataCrawlers</p>
            <p className={styles.tagline}>
              Crawlers steal data while you do other work.
            </p>
          </div>
          <div className={styles.wallet}>
            <span className={styles.walletLabel}>Money</span>
            <span className={styles.walletValue}>161,717</span>
          </div>
        </header>

        <div className={styles.body}>
          <section className={styles.panel}>
            <h2 className={styles.panelTitle}>Your crawlers</h2>
            <p className={styles.panelCopy}>
              Idle bots show the activate form (overflow check). Active bots keep
              the compact status row.
            </p>
          </section>

          <section className={styles.agentList} aria-label="Agents">
            <article className={styles.agentCard} data-state="idle">
              <AgentWorkingLane agent={idle} />
              <div className={styles.agentHead}>
                <h3 className={styles.agentName}>Crawler #1</h3>
                <span className={styles.badge}>idle</span>
              </div>
              <p className={styles.meta}>Idle · ready to activate</p>
              <ActivateForm
                agent={idle}
                busy={false}
                onActivate={() => undefined}
              />
            </article>

            <article className={styles.agentCard} data-state="active">
              <AgentWorkingLane agent={active} />
              <div className={styles.agentHead}>
                  <h3 className={styles.agentName}>Crawler #2</h3>
                <span className={`${styles.badge} ${styles.badgeActive}`}>
                  active
                </span>
              </div>
              <ActiveAgentStatus
                agent={active}
                busy={false}
                onRequestStop={() => setStopOpen(true)}
              />
            </article>

            {Array.from({ length: 8 }, (_, i) => (
              <article
                key={`pad-${i}`}
                className={styles.agentCard}
                data-state="idle"
                data-smoke-pad={i + 3}
              >
                <div className={styles.agentHead}>
                  <h3 className={styles.agentName}>Crawler #{i + 3}</h3>
                  <span className={styles.badge}>idle</span>
                </div>
                <p className={styles.meta}>
                  Scroll marker {i + 3}: shell must be scrolled for this card.
                </p>
              </article>
            ))}
          </section>
        </div>

        {stopOpen ? (
          <StopConfirmModal
            agent={active}
            busy={false}
            onCancel={() => setStopOpen(false)}
            onConfirm={() => setStopOpen(false)}
          />
        ) : null}
      </div>
    </div>
  );
}

import { useCallback, useEffect, useState } from "react";
import {
  randomEntrepeniourSpelling,
  type AuthUserPublic,
  type OsAppId,
  type OsNotification,
} from "@h4ck/shared";
import { fetchMe, fetchStore, logout } from "./api/client";
import { useGlobalClock } from "./hooks/useGlobalClock";
import { useOsNotifications } from "./hooks/useOsNotifications";
import { useOsStatus } from "./hooks/useOsStatus";
import { StatusBar } from "./components/StatusBar";
import {
  NotificationBanner,
  NotificationBell,
} from "./components/NotificationCenter";
import { PoliceLockOverlay } from "./components/PoliceLockOverlay";
import { HomeGrid } from "./components/HomeGrid";
import { AppStub } from "./components/AppStub";
import { AuthPanel } from "./components/AuthPanel";
import { WorkWorkWorkApp } from "./apps/WorkWorkWork";
import { MoneyBankApp } from "./apps/MoneyBank";
import { StoreApp } from "./apps/Store";
import { ServerHubApp } from "./apps/ServerHub";
import { BigBlackMarketApp } from "./apps/BigBlackMarket";
import { UserFacesApp } from "./apps/UserFaces";
import { H4CKApp, type H4ckDeepLinkTarget } from "./apps/H4CK";
import { EntrepeniourApp } from "./apps/Entrepeniour";
import { GlobalNews23App } from "./apps/GlobalNews23";
import { AiAgentsApp } from "./apps/AiAgents";
import { BitchApp } from "./apps/Bitch";
import styles from "./App.module.css";

const DEFAULT_HOME: OsAppId[] = ["store", "userfaces"];

export function App() {
  const clock = useGlobalClock();
  const { display, synced } = clock;
  const [user, setUser] = useState<AuthUserPublic | null>(null);
  const [bootstrapped, setBootstrapped] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [openApp, setOpenApp] = useState<OsAppId | null>(null);
  const [homeApps, setHomeApps] = useState<OsAppId[]>(DEFAULT_HOME);
  const [entreHomeName, setEntreHomeName] = useState(() =>
    randomEntrepeniourSpelling(),
  );
  const [ufDeepLink, setUfDeepLink] = useState<{
    conversationId?: string;
    peerNick?: string;
  } | null>(null);
  const [h4ckDeepLink, setH4ckDeepLink] =
    useState<H4ckDeepLinkTarget | null>(null);

  useEffect(() => {
    if (openApp !== null) return;
    setEntreHomeName((prev) => randomEntrepeniourSpelling(prev));
  }, [openApp]);

  const notifications = useOsNotifications(Boolean(user));
  const osStatus = useOsStatus(Boolean(user));

  const refreshHome = useCallback(async () => {
    const store = await fetchStore();
    setHomeApps(store.installedAppIds);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchMe()
      .then(async (res) => {
        if (cancelled) return;
        setUser(res.user);
        if (res.user) {
          try {
            await refreshHome();
          } catch {
            setHomeApps(DEFAULT_HOME);
          }
        }
      })
      .catch(() => {
        if (!cancelled) setUser(null);
      })
      .finally(() => {
        if (!cancelled) setBootstrapped(true);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshHome]);

  async function handleLogout() {
    if (logoutBusy) return;
    setLogoutBusy(true);
    try {
      await logout();
    } finally {
      setUser(null);
      setOpenApp(null);
      setUfDeepLink(null);
      setH4ckDeepLink(null);
      setHomeApps(DEFAULT_HOME);
      setLogoutBusy(false);
    }
  }

  async function handleAuthed(next: AuthUserPublic) {
    setUser(next);
    try {
      await refreshHome();
    } catch {
      setHomeApps(DEFAULT_HOME);
    }
  }

  useEffect(() => {
    if (!osStatus.policeLocked) return;
    if (openApp && openApp !== "userfaces") {
      setOpenApp(null);
      setUfDeepLink(null);
      setH4ckDeepLink(null);
    }
  }, [osStatus.policeLocked, openApp]);

  const refreshOs = osStatus.refresh;
  const latestNotifId =
    notifications.banner?.id ?? notifications.items[0]?.id ?? null;
  const latestNotifKind =
    notifications.banner?.kind ?? notifications.items[0]?.kind ?? null;

  useEffect(() => {
    if (!user || !latestNotifId) return;
    if (latestNotifKind === "police_lock" || latestNotifKind === "hack_complete") {
      void refreshOs();
    }
  }, [latestNotifId, latestNotifKind, refreshOs, user]);

  function openFromNotification(n: OsNotification) {
    void notifications.markRead(n.id);
    notifications.dismissBanner();
    notifications.setTrayOpen(false);

    const href = n.href;
    if (!href) return;

    if (href.app === "userfaces") {
      setUfDeepLink({
        conversationId: href.conversationId,
        peerNick: href.peerNick,
      });
      setOpenApp("userfaces");
      return;
    }

    // Non-chat apps stay offline during police lock.
    if (osStatus.policeLocked) return;

    setUfDeepLink(null);
    setH4ckDeepLink(null);
    setOpenApp(href.app);
  }

  function renderOpenApp() {
    if (!openApp) return null;
    if (openApp === "store") {
      return (
        <StoreApp
          onClose={() => setOpenApp(null)}
          onInstalled={() => {
            void refreshHome();
          }}
          onOpenApp={(appId) => {
            setUfDeepLink(null);
            setH4ckDeepLink(null);
            setOpenApp(appId);
          }}
        />
      );
    }
    if (openApp === "workworkwork") {
      return <WorkWorkWorkApp onClose={() => setOpenApp(null)} />;
    }
    if (openApp === "moneybank") {
      return <MoneyBankApp onClose={() => setOpenApp(null)} />;
    }
    if (openApp === "serverhub") {
      return <ServerHubApp onClose={() => setOpenApp(null)} />;
    }
    if (openApp === "bigblackmarket") {
      return <BigBlackMarketApp onClose={() => setOpenApp(null)} />;
    }
    if (openApp === "userfaces") {
      return (
        <UserFacesApp
          key={
            ufDeepLink
              ? `uf-${ufDeepLink.conversationId ?? ""}-${ufDeepLink.peerNick ?? ""}`
              : "uf-default"
          }
          onClose={() => {
            setOpenApp(null);
            setUfDeepLink(null);
          }}
          initialConversationId={ufDeepLink?.conversationId ?? null}
          initialPeerNick={ufDeepLink?.peerNick ?? null}
          onOpenH4ck={(target) => {
            setUfDeepLink(null);
            setH4ckDeepLink(target);
            setOpenApp("h4ck");
          }}
        />
      );
    }
    if (openApp === "h4ck") {
      return (
        <H4CKApp
          key={
            h4ckDeepLink
              ? `h4ck-${h4ckDeepLink.targetKind}-${h4ckDeepLink.targetId}`
              : "h4ck-default"
          }
          onClose={() => {
            setOpenApp(null);
            setH4ckDeepLink(null);
          }}
          initialTarget={h4ckDeepLink}
        />
      );
    }
    if (openApp === "entrepeniour") {
      return <EntrepeniourApp onClose={() => setOpenApp(null)} />;
    }
    if (openApp === "globalnews23") {
      return <GlobalNews23App onClose={() => setOpenApp(null)} />;
    }
    if (openApp === "aiagents") {
      return <AiAgentsApp onClose={() => setOpenApp(null)} />;
    }
    if (openApp === "bitch") {
      return <BitchApp onClose={() => setOpenApp(null)} />;
    }
    return <AppStub appId={openApp} onClose={() => setOpenApp(null)} />;
  }

  return (
    <div className={styles.os}>
      <div className={styles.wallpaper} aria-hidden="true" />
      <StatusBar
        clockLabel={display}
        clockSynced={synced}
        user={user}
        onLogout={() => void handleLogout()}
        logoutBusy={logoutBusy}
        tracking={user ? osStatus.tracking : null}
        policeLocked={osStatus.policeLocked}
        trailingStart={
          user ? (
            <NotificationBell
              unreadCount={notifications.unreadCount}
              open={notifications.trayOpen}
              onToggle={() =>
                notifications.setTrayOpen(!notifications.trayOpen)
              }
              items={notifications.items}
              onSelect={openFromNotification}
              onMarkAllRead={() => void notifications.markAllRead()}
              loading={notifications.loading}
              settled={notifications.settled}
              markAllBusy={notifications.markAllBusy}
            />
          ) : null
        }
      />

      <NotificationBanner
        notification={notifications.banner}
        onActivate={openFromNotification}
        onDismiss={notifications.dismissBanner}
      />

      {user && osStatus.policeLocked && osStatus.policeLockUntil ? (
        <PoliceLockOverlay lockUntil={osStatus.policeLockUntil} />
      ) : null}

      <div className={styles.stage}>
        {!bootstrapped ? (
          <p className={styles.loading}>Booting OS…</p>
        ) : !user ? (
          <AuthPanel onAuthed={(u) => void handleAuthed(u)} />
        ) : (
          <>
            {openApp ? (
              renderOpenApp()
            ) : (
              <HomeGrid
                appIds={homeApps}
                policeLocked={osStatus.policeLocked}
                nameOverrides={{ entrepeniour: entreHomeName }}
                clock={{
                  timeWithSeconds: clock.timeWithSeconds,
                  dateLabel: clock.dateLabel,
                  gameDayUtc: clock.gameDayUtc,
                  synced: clock.synced,
                }}
                onOpenApp={(id) => {
                  if (osStatus.policeLocked && id !== "userfaces") return;
                  setUfDeepLink(null);
                  setH4ckDeepLink(null);
                  setOpenApp(id);
                }}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}

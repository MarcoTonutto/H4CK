import { useCallback, useEffect, useState } from "react";
import type { AuthUserPublic, OsAppId, OsNotification } from "@h4ck/shared";
import { fetchMe, fetchStore, logout } from "./api/client";
import { useGlobalClock } from "./hooks/useGlobalClock";
import { useOsNotifications } from "./hooks/useOsNotifications";
import { StatusBar } from "./components/StatusBar";
import {
  NotificationBanner,
  NotificationBell,
} from "./components/NotificationCenter";
import { HomeGrid } from "./components/HomeGrid";
import { Dock } from "./components/Dock";
import { AppStub } from "./components/AppStub";
import { AuthPanel } from "./components/AuthPanel";
import { WorkWorkWorkApp } from "./apps/WorkWorkWork";
import { MoneyBankApp } from "./apps/MoneyBank";
import { StoreApp } from "./apps/Store";
import { ServerHubApp } from "./apps/ServerHub";
import { BigBlackMarketApp } from "./apps/BigBlackMarket";
import { UserFacesApp } from "./apps/UserFaces";
import { H4CKApp } from "./apps/H4CK";
import styles from "./App.module.css";

const DEFAULT_HOME: OsAppId[] = ["userfaces", "store"];

export function App() {
  const { display, synced } = useGlobalClock();
  const [user, setUser] = useState<AuthUserPublic | null>(null);
  const [bootstrapped, setBootstrapped] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [openApp, setOpenApp] = useState<OsAppId | null>(null);
  const [homeApps, setHomeApps] = useState<OsAppId[]>(DEFAULT_HOME);
  const [ufDeepLink, setUfDeepLink] = useState<{
    conversationId?: string;
    peerNick?: string;
  } | null>(null);

  const notifications = useOsNotifications(Boolean(user));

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

    setUfDeepLink(null);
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
        />
      );
    }
    if (openApp === "h4ck") {
      return <H4CKApp onClose={() => setOpenApp(null)} />;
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

      <div className={styles.stage}>
        {!bootstrapped ? (
          <p className={styles.loading}>Booting OS…</p>
        ) : !user ? (
          <AuthPanel onAuthed={(u) => void handleAuthed(u)} />
        ) : (
          <>
            {openApp ? (
              <>
                {renderOpenApp()}
                <Dock
                  onHome={() => {
                    setOpenApp(null);
                    setUfDeepLink(null);
                  }}
                />
              </>
            ) : (
              <HomeGrid
                appIds={homeApps}
                onOpenApp={(id) => {
                  setUfDeepLink(null);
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

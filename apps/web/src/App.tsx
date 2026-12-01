import { useCallback, useEffect, useState } from "react";
import type { AuthUserPublic, OsAppId } from "@h4ck/shared";
import { fetchMe, fetchStore, logout } from "./api/client";
import { useGlobalClock } from "./hooks/useGlobalClock";
import { StatusBar } from "./components/StatusBar";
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
import styles from "./App.module.css";

const DEFAULT_HOME: OsAppId[] = ["userfaces", "store"];

export function App() {
  const { display, synced } = useGlobalClock();
  const [user, setUser] = useState<AuthUserPublic | null>(null);
  const [bootstrapped, setBootstrapped] = useState(false);
  const [openApp, setOpenApp] = useState<OsAppId | null>(null);
  const [homeApps, setHomeApps] = useState<OsAppId[]>(DEFAULT_HOME);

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
    try {
      await logout();
    } finally {
      setUser(null);
      setOpenApp(null);
      setHomeApps(DEFAULT_HOME);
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

  function renderOpenApp() {
    if (!openApp) return null;
    if (openApp === "store") {
      return (
        <StoreApp
          onClose={() => setOpenApp(null)}
          onInstalled={() => {
            void refreshHome();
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
      return <UserFacesApp onClose={() => setOpenApp(null)} />;
    }
    return <AppStub appId={openApp} onClose={() => setOpenApp(null)} />;
  }

  return (
    <div className={styles.os}>
      <div className={styles.wallpaper} aria-hidden="true" />
      <StatusBar clockLabel={display} clockSynced={synced} />

      <div className={styles.stage}>
        {!bootstrapped ? (
          <p className={styles.loading}>Booting OS…</p>
        ) : !user ? (
          <AuthPanel onAuthed={(u) => void handleAuthed(u)} />
        ) : (
          <>
            <div className={styles.session}>
              <span className={styles.email}>{user.email}</span>
              <button
                type="button"
                className={styles.logout}
                onClick={() => void handleLogout()}
              >
                Log out
              </button>
            </div>
            {openApp ? (
              renderOpenApp()
            ) : (
              <HomeGrid appIds={homeApps} onOpenApp={setOpenApp} />
            )}
            <Dock onHome={() => setOpenApp(null)} />
          </>
        )}
      </div>
    </div>
  );
}

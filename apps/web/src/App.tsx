import { useEffect, useState } from "react";
import type { AuthUserPublic, StubAppId } from "@h4ck/shared";
import { fetchMe, logout } from "./api/client";
import { useGlobalClock } from "./hooks/useGlobalClock";
import { StatusBar } from "./components/StatusBar";
import { HomeGrid } from "./components/HomeGrid";
import { Dock } from "./components/Dock";
import { AppStub } from "./components/AppStub";
import { AuthPanel } from "./components/AuthPanel";
import { WorkWorkWorkApp } from "./apps/WorkWorkWork";
import { MoneyBankApp } from "./apps/MoneyBank";
import styles from "./App.module.css";

export function App() {
  const { display, synced } = useGlobalClock();
  const [user, setUser] = useState<AuthUserPublic | null>(null);
  const [bootstrapped, setBootstrapped] = useState(false);
  const [openApp, setOpenApp] = useState<StubAppId | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchMe()
      .then((res) => {
        if (!cancelled) setUser(res.user);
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
  }, []);

  async function handleLogout() {
    try {
      await logout();
    } finally {
      setUser(null);
      setOpenApp(null);
    }
  }

  function renderOpenApp() {
    if (!openApp) return null;
    if (openApp === "workworkwork") {
      return <WorkWorkWorkApp onClose={() => setOpenApp(null)} />;
    }
    if (openApp === "moneybank") {
      return <MoneyBankApp onClose={() => setOpenApp(null)} />;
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
          <AuthPanel onAuthed={setUser} />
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
            {openApp ? renderOpenApp() : <HomeGrid onOpenApp={setOpenApp} />}
            <Dock onHome={() => setOpenApp(null)} />
          </>
        )}
      </div>
    </div>
  );
}

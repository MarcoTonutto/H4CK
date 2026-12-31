import { useCallback, useEffect, useRef, useState } from "react";
import {
  GAMBERO_NICK,
  homeItemKey,
  randomEntrepeniourSpelling,
  type AuthUserPublic,
  type HomeActiveHackView,
  type HomeLayoutItem,
  type FakeNewserHackType,
  type OsAppId,
  type OsNotification,
  isFakeNewserHackType,
} from "@h4ck/shared";
import {
  dismissAlphaWelcome,
  fetchMe,
  fetchStore,
  logout,
  saveHomeLayout,
} from "./api/client";
import { useGlobalClock } from "./hooks/useGlobalClock";
import { useOsNotifications } from "./hooks/useOsNotifications";
import { useOsStatus } from "./hooks/useOsStatus";
import { useCompanyChatTray } from "./hooks/useCompanyChatTray";
import { useSyndicateCipherTray } from "./hooks/useSyndicateCipherTray";
import { StatusBar } from "./components/StatusBar";
import {
  CompanyChatBell,
  MessagesBell,
  NotificationBanner,
  NotificationBell,
  SyndicateChatBell,
} from "./components/NotificationCenter";
import { PoliceLockOverlay } from "./components/PoliceLockOverlay";
import { HomeGrid } from "./components/HomeGrid";
import { AppStub } from "./components/AppStub";
import { AuthPanel } from "./components/AuthPanel";
import { EmailLinkPanel, readEmailLink } from "./components/EmailLinkPanel";
import { OsInstallAnimation } from "./components/OsInstallAnimation";
import { OsUserFacesSetup } from "./components/OsUserFacesSetup";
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
import { FigaApp } from "./apps/Figa";
import { StockAndTonicApp } from "./apps/StockAndTonic";
import { DeadDropDonutApp } from "./apps/DeadDropDonut";
import { MailApp } from "./apps/Mail";
import { VirusApp } from "./apps/Virus";
import { AntivirusApp } from "./apps/Antivirus";
import { FakeNewserApp } from "./apps/FakeNewser";
import { AiHelpersApp } from "./apps/AiHelpers";
import { CasynoApp } from "./apps/Casyno";
import { AmarketApp } from "./apps/Amarket";
import { SyndicateCoordinatorApp } from "./apps/SyndicateCoordinator";
import { AdminApp } from "./apps/Admin";
import { MissionsApp } from "./apps/Missions";
import { WikiApp } from "./apps/Wiki";
import { AccountScreen } from "./components/AccountScreen";
import { AlphaWelcome } from "./components/AlphaWelcome";
import {
  LegalDocument,
  type LegalKind,
} from "./components/LegalDocument";
import { UserFacesProfileOpener } from "./lib/userFacesNavigation";
import styles from "./App.module.css";

const DEFAULT_HOME: HomeLayoutItem[] = [
  { kind: "app", id: "store" },
  { kind: "app", id: "userfaces" },
];

const HOME_POLL_MS = 8_000;

function publicLegalKind(): LegalKind | null {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  if (path === "/privacy") return "privacy";
  if (path === "/terms") return "terms";
  return null;
}

export function App() {
  const clock = useGlobalClock();
  const { display, synced } = clock;
  const [user, setUser] = useState<AuthUserPublic | null>(null);
  const [emailLink, setEmailLink] = useState(readEmailLink);

  useEffect(() => {
    const onHashChange = () => setEmailLink(readEmailLink());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  useEffect(() => {
    const clearUser = () => {
      meFetchGen.current += 1;
      setUser(null);
      setFirstAccessPhase(null);
      setOpenApp(null);
      setAccountOpen(false);
      setLegalPage(null);
      setUfDeepLink(null);
      setH4ckDeepLink(null);
      setHomeItems(DEFAULT_HOME);
      setHomeMoney(null);
      setActiveHacks([]);
    };
    const onRevoked = () => {
      const generation = meFetchGen.current;
      void fetchMe()
        .then((result) => {
          if (!result.user && generation === meFetchGen.current) clearUser();
        })
        .catch(() => {
          /* The server already refuses requests from a revoked session. */
        });
    };
    window.addEventListener("h4ck:session-revoked", onRevoked);
    return () => window.removeEventListener("h4ck:session-revoked", onRevoked);
  }, []);
  const [bootstrapped, setBootstrapped] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  /**
   * Resume-safe first-access phases after register/login without a profile:
   * boot → UserFaces setup → short first-launch animation → home.
   */
  const [firstAccessPhase, setFirstAccessPhase] = useState<
    "boot" | "profile" | "launch" | null
  >(null);
  const [wikiOpen, setWikiOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [legalPage, setLegalPage] = useState<LegalKind | null>(null);
  const [welcomeBusy, setWelcomeBusy] = useState(false);
  const [openApp, setOpenApp] = useState<OsAppId | null>(null);
  const [homeItems, setHomeItems] = useState<HomeLayoutItem[]>(DEFAULT_HOME);
  const [homeMoney, setHomeMoney] = useState<number | null>(null);
  const [activeHacks, setActiveHacks] = useState<HomeActiveHackView[]>([]);
  const homeSaveTimer = useRef(0);
  /** Bumps so an in-flight /api/auth/me cannot clobber a newer register/login. */
  const meFetchGen = useRef(0);
  const [entreHomeName, setEntreHomeName] = useState(() =>
    randomEntrepeniourSpelling(),
  );
  const [ufDeepLink, setUfDeepLink] = useState<{
    conversationId?: string;
    peerNick?: string;
    /** Open public profile for this nick (takes priority over chat deep-link). */
    profileNick?: string;
  } | null>(null);
  const [h4ckDeepLink, setH4ckDeepLink] =
    useState<H4ckDeepLinkTarget | null>(null);
  const [fakeNewserLink, setFakeNewserLink] = useState<{
    nationId: string;
    hackType: FakeNewserHackType;
  } | null>(null);

  useEffect(() => {
    if (openApp !== null) return;
    setEntreHomeName((prev) => randomEntrepeniourSpelling(prev));
  }, [openApp]);

  /**
   * Never enter the game shell while the account still needs a public profile.
   * Derives boot if phase was cleared by a stale fetch or a cached older shell.
   */
  const needsProfileSetup = user?.needsUserFacesProfile === true;
  const accessPhase: "boot" | "profile" | "launch" | null = needsProfileSetup
    ? (firstAccessPhase ?? "boot")
    : firstAccessPhase === "launch"
      ? "launch"
      : null;
  const gameReady = Boolean(user) && !accessPhase;
  const notifications = useOsNotifications(gameReady);
  const osStatus = useOsStatus(gameReady);
  const cipherTray = useSyndicateCipherTray(gameReady);
  const companyTray = useCompanyChatTray(gameReady);

  useEffect(() => {
    if (!needsProfileSetup) return;
    setFirstAccessPhase((prev) => prev ?? "boot");
  }, [needsProfileSetup, user?.id]);

  useEffect(() => {
    if (openApp === "syndicatecoordinator") return;
    void cipherTray.refreshMembership();
  }, [openApp, cipherTray.refreshMembership]);

  useEffect(() => {
    if (openApp === "entrepeniour" || openApp === "workworkwork") return;
    void companyTray.refreshMembership();
  }, [openApp, companyTray.refreshMembership]);

  const closeHeaderTrays = useCallback(() => {
    cipherTray.close();
    companyTray.close();
    notifications.setAlertsOpen(false);
    notifications.setMessagesOpen(false);
  }, [cipherTray, companyTray, notifications]);

  const refreshHome = useCallback(async () => {
    const store = await fetchStore();
    setHomeItems(store.homeLayout);
    setHomeMoney(store.money);
    setActiveHacks(store.activeHackJobs ?? []);
  }, []);

  const persistHomeOrder = useCallback((next: HomeLayoutItem[]) => {
    setHomeItems(next);
    window.clearTimeout(homeSaveTimer.current);
    homeSaveTimer.current = window.setTimeout(() => {
      void saveHomeLayout(next.map(homeItemKey)).catch(() => {
        /* keep optimistic order; next refreshHome corrects */
      });
    }, 280);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const bootGen = ++meFetchGen.current;
    fetchMe()
      .then(async (res) => {
        if (cancelled || bootGen !== meFetchGen.current) return;
        // Stale /me with null must not wipe a session created while it was in flight.
        if (!res.user) {
          setUser((current) => {
            if (current) return current;
            return null;
          });
          return;
        }
        setUser(res.user);
        if (res.user.needsUserFacesProfile) {
          setFirstAccessPhase((prev) => prev ?? "boot");
          setHomeItems(DEFAULT_HOME);
          setHomeMoney(null);
          setActiveHacks([]);
          return;
        }
        setFirstAccessPhase((prev) => (prev === "launch" ? prev : null));
        try {
          await refreshHome();
        } catch {
          setHomeItems(DEFAULT_HOME);
          setHomeMoney(null);
          setActiveHacks([]);
        }
      })
      .catch(() => {
        if (!cancelled && bootGen === meFetchGen.current) {
          setUser((current) => current ?? null);
        }
      })
      .finally(() => {
        if (!cancelled && bootGen === meFetchGen.current) {
          setBootstrapped(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [refreshHome]);

  useEffect(() => {
    if (!user || openApp || accessPhase) return;
    let cancelled = false;
    // Refresh as soon as the player returns to home (widgets stay live).
    void refreshHome().catch(() => {
      /* keep last known */
    });
    const timer = window.setInterval(() => {
      if (cancelled) return;
      void refreshHome().catch(() => {
        /* keep last known */
      });
    }, HOME_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [user, openApp, accessPhase, refreshHome]);

  async function handleLogout() {
    if (logoutBusy) return;
    setLogoutBusy(true);
    meFetchGen.current += 1;
    try {
      await logout();
    } finally {
      setUser(null);
      setFirstAccessPhase(null);
      setOpenApp(null);
      setAccountOpen(false);
      setLegalPage(null);
      setUfDeepLink(null);
      setH4ckDeepLink(null);
      setHomeItems(DEFAULT_HOME);
      setHomeMoney(null);
      setActiveHacks([]);
      setLogoutBusy(false);
    }
  }

  async function handleAuthed(next: AuthUserPublic) {
    meFetchGen.current += 1;
    setUser(next);
    if (next.needsUserFacesProfile === true) {
      setFirstAccessPhase("boot");
      setHomeItems(DEFAULT_HOME);
      setHomeMoney(null);
      setActiveHacks([]);
      // Confirm flag from server (guards against a stale client response shape).
      void fetchMe()
        .then((res) => {
          if (!res.user) return;
          setUser(res.user);
          if (res.user.needsUserFacesProfile === true) {
            setFirstAccessPhase((prev) => prev ?? "boot");
          }
        })
        .catch(() => {
          /* keep optimistic session from register/login */
        });
      return;
    }
    setFirstAccessPhase(null);
    try {
      await refreshHome();
    } catch {
      setHomeItems(DEFAULT_HOME);
      setHomeMoney(null);
      setActiveHacks([]);
    }
  }

  function finishFirstLaunchAnimation() {
    setFirstAccessPhase(null);
    setUfDeepLink({ peerNick: GAMBERO_NICK });
    setOpenApp("userfaces");
  }

  async function handleUserFacesSetupComplete() {
    setUser((current) =>
      current ? { ...current, needsUserFacesProfile: false } : current,
    );
    setFirstAccessPhase("launch");
    try {
      await refreshHome();
    } catch {
      setHomeItems(DEFAULT_HOME);
      setHomeMoney(null);
      setActiveHacks([]);
    }
  }

  useEffect(() => {
    if (!osStatus.policeLocked) return;
    if (openApp && openApp !== "userfaces" && openApp !== "admin") {
      setOpenApp(null);
      setUfDeepLink(null);
      setH4ckDeepLink(null);
    }
  }, [osStatus.policeLocked, openApp]);

  const refreshOs = osStatus.refresh;
  const latestAlert = notifications.alertItems[0] ?? null;
  const latestNotifId = notifications.banner?.id ?? latestAlert?.id ?? null;
  const latestNotifKind =
    notifications.banner?.kind ?? latestAlert?.kind ?? null;

  useEffect(() => {
    if (!user || !latestNotifId) return;
    if (latestNotifKind === "police_lock" || latestNotifKind === "hack_complete") {
      void refreshOs();
    }
  }, [latestNotifId, latestNotifKind, refreshOs, user]);

  const openUserFacesProfile = useCallback((nick: string) => {
    const trimmed = nick.trim();
    if (!trimmed) return;
    closeHeaderTrays();
    notifications.dismissBanner();
    setH4ckDeepLink(null);
    setUfDeepLink({ profileNick: trimmed });
    setOpenApp("userfaces");
  }, [closeHeaderTrays, notifications]);

  function openFromNotification(n: OsNotification) {
    void notifications.markRead(n.id);
    notifications.dismissBanner();
    closeHeaderTrays();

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

    // Non-chat apps stay offline during police lock (Admin stays available).
    if (osStatus.policeLocked && href.app !== "admin") return;

    setUfDeepLink(null);
    setH4ckDeepLink(null);
    setOpenApp(href.app);
  }

  function renderOpenApp() {
    if (wikiOpen) {
      return <WikiApp onClose={() => setWikiOpen(false)} />;
    }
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
              ? `uf-${ufDeepLink.profileNick ?? ""}-${ufDeepLink.conversationId ?? ""}-${ufDeepLink.peerNick ?? ""}`
              : "uf-default"
          }
          onClose={() => {
            setOpenApp(null);
            setUfDeepLink(null);
          }}
          initialConversationId={ufDeepLink?.conversationId ?? null}
          initialPeerNick={ufDeepLink?.peerNick ?? null}
          initialProfileNick={ufDeepLink?.profileNick ?? null}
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
    if (openApp === "figa") {
      return <FigaApp onClose={() => setOpenApp(null)} />;
    }
    if (openApp === "stockandtonic") {
      return <StockAndTonicApp onClose={() => setOpenApp(null)} />;
    }
    if (openApp === "deaddropdonut") {
      return <DeadDropDonutApp onClose={() => setOpenApp(null)} />;
    }
    if (openApp === "mail") {
      return <MailApp onClose={() => setOpenApp(null)} />;
    }
    if (openApp === "virus") {
      return <VirusApp onClose={() => setOpenApp(null)} />;
    }
    if (openApp === "antivirus") {
      return <AntivirusApp onClose={() => setOpenApp(null)} />;
    }
    if (openApp === "aihelpers") {
      return <AiHelpersApp onClose={() => setOpenApp(null)} />;
    }
    if (openApp === "casyno") {
      return <CasynoApp onClose={() => setOpenApp(null)} />;
    }
    if (openApp === "amarket") {
      return <AmarketApp onClose={() => setOpenApp(null)} />;
    }
    if (openApp === "fakenewser") {
      return (
        <FakeNewserApp
          onClose={() => {
            setOpenApp(null);
            setFakeNewserLink(null);
          }}
          initialNationId={fakeNewserLink?.nationId ?? null}
          initialHackType={fakeNewserLink?.hackType ?? null}
        />
      );
    }
    if (openApp === "syndicatecoordinator") {
      return <SyndicateCoordinatorApp onClose={() => setOpenApp(null)} />;
    }
    if (openApp === "missions") {
      return (
        <MissionsApp
          onClose={() => setOpenApp(null)}
          onOpenTradeApp={(app) => setOpenApp(app)}
          onOpenH4ck={(target) => {
            if (
              target.hackType &&
              isFakeNewserHackType(target.hackType)
            ) {
              setFakeNewserLink({
                nationId: target.targetId,
                hackType: target.hackType,
              });
              setOpenApp("fakenewser");
              return;
            }
            setH4ckDeepLink(target);
            setOpenApp("h4ck");
          }}
        />
      );
    }
    if (openApp === "admin") {
      return (
        <AdminApp
          onClose={() => setOpenApp(null)}
          selfAccountId={user?.id ?? ""}
        />
      );
    }
    return <AppStub appId={openApp} onClose={() => setOpenApp(null)} />;
  }

  if (emailLink) {
    return (
      <div className={styles.os}>
        <div className={styles.wallpaper} aria-hidden="true" />
        <div className={styles.stage}>
          <EmailLinkPanel
            key={`${emailLink.action}:${emailLink.token}`}
            link={emailLink}
          />
        </div>
      </div>
    );
  }

  const publicLegal = publicLegalKind();
  if (publicLegal) {
    return (
      <div className={styles.os}>
        <LegalDocument
          kind={publicLegal}
          backLabel="Sign in"
          onBack={() => {
            window.location.assign("/");
          }}
        />
      </div>
    );
  }

  return (
    <UserFacesProfileOpener openProfile={openUserFacesProfile}>
    <div className={styles.os}>
      <div className={styles.wallpaper} aria-hidden="true" />
      <StatusBar
        clockLabel={display}
        clockSynced={synced}
        user={user}
        onLogout={() => void handleLogout()}
        logoutBusy={logoutBusy}
        onOpenWiki={
          gameReady
            ? () => {
                setOpenApp(null);
                setAccountOpen(false);
                setLegalPage(null);
                setUfDeepLink(null);
                setH4ckDeepLink(null);
                setWikiOpen(true);
              }
            : undefined
        }
        onOpenAccount={
          gameReady
            ? () => {
                closeHeaderTrays();
                setOpenApp(null);
                setWikiOpen(false);
                setUfDeepLink(null);
                setH4ckDeepLink(null);
                setLegalPage(null);
                setAccountOpen(true);
              }
            : undefined
        }
        trailingStart={
          gameReady ? (
            <>
              {cipherTray.inSyndicate ? (
                <SyndicateChatBell
                  syndicateName={cipherTray.syndicateName}
                  unreadCount={cipherTray.unreadCount}
                  open={cipherTray.open}
                  onToggle={() => {
                    const next = !cipherTray.open;
                    closeHeaderTrays();
                    if (next) cipherTray.toggle();
                  }}
                  onClose={cipherTray.close}
                  messages={cipherTray.messages}
                  mutedUntil={cipherTray.mutedUntil}
                  draft={cipherTray.draft}
                  setDraft={cipherTray.setDraft}
                  onSend={() => void cipherTray.send()}
                  loading={cipherTray.loading}
                  settled={cipherTray.settled}
                  busy={cipherTray.busy}
                  error={cipherTray.error}
                />
              ) : null}
              {companyTray.inCompany ? (
                <CompanyChatBell
                  companyName={companyTray.companyName}
                  unreadCount={companyTray.unreadCount}
                  open={companyTray.open}
                  onToggle={() => {
                    const next = !companyTray.open;
                    closeHeaderTrays();
                    if (next) companyTray.toggle();
                  }}
                  onClose={companyTray.close}
                  messages={companyTray.messages}
                  draft={companyTray.draft}
                  setDraft={companyTray.setDraft}
                  onSend={() => void companyTray.send()}
                  loading={companyTray.loading}
                  settled={companyTray.settled}
                  busy={companyTray.busy}
                  error={companyTray.error}
                />
              ) : null}
              <MessagesBell
                unreadCount={notifications.unreadMessages}
                open={notifications.messagesOpen}
                onToggle={() => {
                  const next = !notifications.messagesOpen;
                  closeHeaderTrays();
                  if (next) notifications.setMessagesOpen(true);
                }}
                onClose={() => notifications.setMessagesOpen(false)}
                items={notifications.messageItems}
                onSelect={openFromNotification}
                onMarkAllRead={() => void notifications.markAllMessagesRead()}
                loading={notifications.loading}
                settled={notifications.settled}
                markAllBusy={notifications.markAllMessagesBusy}
              />
              <NotificationBell
                unreadCount={notifications.unreadAlerts}
                open={notifications.alertsOpen}
                onToggle={() => {
                  const next = !notifications.alertsOpen;
                  closeHeaderTrays();
                  if (next) notifications.setAlertsOpen(true);
                }}
                onClose={() => notifications.setAlertsOpen(false)}
                items={notifications.alertItems}
                onSelect={openFromNotification}
                onMarkAllRead={() => void notifications.markAllAlertsRead()}
                loading={notifications.loading}
                settled={notifications.settled}
                markAllBusy={notifications.markAllAlertsBusy}
              />
            </>
          ) : null
        }
      />

      {user?.showAlphaWelcome && gameReady ? (
        <AlphaWelcome
          busy={welcomeBusy}
          onDismiss={() => {
            if (welcomeBusy) return;
            setWelcomeBusy(true);
            void dismissAlphaWelcome()
              .then(() => {
                setUser((current) =>
                  current ? { ...current, showAlphaWelcome: false } : current,
                );
              })
              .finally(() => setWelcomeBusy(false));
          }}
          onOpenPrivacy={() => {
            setAccountOpen(false);
            setOpenApp(null);
            setWikiOpen(false);
            setLegalPage("privacy");
          }}
          onOpenTerms={() => {
            setAccountOpen(false);
            setOpenApp(null);
            setWikiOpen(false);
            setLegalPage("terms");
          }}
        />
      ) : null}

      {accessPhase === "boot" ? (
        <OsInstallAnimation
          mode="boot"
          onDone={() => setFirstAccessPhase("profile")}
        />
      ) : null}
      {accessPhase === "launch" ? (
        <OsInstallAnimation
          mode="firstLaunch"
          onDone={finishFirstLaunchAnimation}
        />
      ) : null}

      <NotificationBanner
        notification={notifications.banner}
        onActivate={openFromNotification}
        onDismiss={notifications.dismissBanner}
      />

      {gameReady && osStatus.policeLocked && osStatus.policeLockUntil ? (
        <PoliceLockOverlay lockUntil={osStatus.policeLockUntil} />
      ) : null}

      <div className={styles.stage}>
        {!bootstrapped ? (
          <p className={styles.loading}>Booting OS…</p>
        ) : !user ? (
          <AuthPanel onAuthed={(u) => void handleAuthed(u)} />
        ) : accessPhase === "profile" ? (
          <OsUserFacesSetup
            onComplete={() => void handleUserFacesSetupComplete()}
          />
        ) : accessPhase ? (
          <p className={styles.loading}>Preparing OS…</p>
        ) : (
          <>
            {legalPage ? (
              <LegalDocument
                kind={legalPage}
                backLabel={accountOpen ? "Account" : "Home"}
                onBack={() => setLegalPage(null)}
              />
            ) : accountOpen ? (
              <AccountScreen
                onClose={() => setAccountOpen(false)}
                onOpenLegal={(kind) => setLegalPage(kind)}
                onDeleted={() => {
                  setUser(null);
                  setAccountOpen(false);
                  setLegalPage(null);
                  setOpenApp(null);
                  setHomeItems(DEFAULT_HOME);
                  setHomeMoney(null);
                  setActiveHacks([]);
                }}
              />
            ) : wikiOpen || openApp ? (
              renderOpenApp()
            ) : (
              <HomeGrid
                items={homeItems}
                onReorder={persistHomeOrder}
                money={homeMoney}
                activeHacks={activeHacks}
                h4ckInstalled={homeItems.some(
                  (item) =>
                    item.kind === "app" &&
                    (item.id === "h4ck" || item.id === "fakenewser"),
                )}
                tracking={osStatus.tracking}
                policeLocked={osStatus.policeLocked}
                nameOverrides={{ entrepeniour: entreHomeName }}
                clock={{
                  timeWithSeconds: clock.timeWithSeconds,
                  dateLabel: clock.dateLabel,
                  gameDayUtc: clock.gameDayUtc,
                  synced: clock.synced,
                }}
                onOpenApp={(id) => {
                  if (
                    osStatus.policeLocked &&
                    id !== "userfaces" &&
                    id !== "admin"
                  ) {
                    return;
                  }
                  closeHeaderTrays();
                  notifications.dismissBanner();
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
    </UserFacesProfileOpener>
  );
}

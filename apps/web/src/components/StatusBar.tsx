import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { playerAvatarUrl, type AuthUserPublic } from "@h4ck/shared";
import { fetchUserFacesMe } from "../api/client";
import {
  rememberAvatarUrl,
  useLiveAvatarUrl,
} from "../lib/userFacesAvatarCache";
import { APP_VERSION } from "../version";
import { BusyLabel } from "./Loading";
import styles from "./StatusBar.module.css";

interface StatusBarProps {
  clockLabel: string;
  clockSynced: boolean;
  user?: AuthUserPublic | null;
  onLogout?: () => void;
  logoutBusy?: boolean;
  onOpenWiki?: () => void;
  onOpenAccount?: () => void;
  trailingStart?: ReactNode;
  /** Optional override (DEV smoke / tests); skips UserFaces fetch when set. */
  profileNick?: string | null;
  profileAvatarUrl?: string | null;
}

function avatarInitials(email: string): string {
  const local = email.split("@")[0] ?? email;
  const parts = local.split(/[._\-+]/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return local.slice(0, 2).toUpperCase() || "?";
}

function avatarLetter(nick: string): string {
  return (nick.trim()[0] ?? "?").toUpperCase();
}

/** Random fill 0.35–1.0, chosen once per page load (no device APIs). */
function randomFillLevel(): number {
  return 0.35 + Math.random() * 0.65;
}

/** Decorative Wi-Fi glyph with a random arc fill; no network reading. */
function FakeWifiIcon({ level }: { level: number }) {
  const arcs = level >= 0.85 ? 3 : level >= 0.55 ? 2 : 1;
  return (
    <span
      className={styles.wifi}
      aria-hidden="true"
      title=""
      data-level={arcs}
    >
      <svg
        className={styles.wifiSvg}
        viewBox="0 0 24 24"
        width="16"
        height="16"
        focusable="false"
      >
        <path
          className={styles.wifiArc}
          d="M4.5 9.6c4.1-4 10.9-4 15 0"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          opacity={arcs >= 3 ? 0.95 : 0.22}
        />
        <path
          className={styles.wifiArc}
          d="M7.2 12.6c2.7-2.5 6.9-2.5 9.6 0"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          opacity={arcs >= 2 ? 0.85 : 0.22}
        />
        <path
          className={styles.wifiArc}
          d="M9.8 15.5c1.3-1.1 3.1-1.1 4.4 0"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          opacity={0.95}
        />
        <circle cx="12" cy="18.2" r="1.35" fill="currentColor" />
      </svg>
    </span>
  );
}

/** Decorative battery with a random fill; no device battery reading. */
function FakeBatteryIcon({ level }: { level: number }) {
  const pct = Math.max(35, Math.min(100, Math.round(level * 100)));
  return (
    <div
      className={styles.fakeBattery}
      aria-hidden="true"
      data-level={pct >= 80 ? "high" : pct >= 45 ? "mid" : "low"}
    >
      <span className={styles.battery}>
        <span className={styles.batteryBody}>
          <span
            className={styles.batteryFill}
            style={{ width: `${pct}%` }}
          />
        </span>
        <span className={styles.batteryCap} />
      </span>
    </div>
  );
}

export function StatusBar({
  clockLabel,
  clockSynced,
  user = null,
  onLogout,
  logoutBusy = false,
  onOpenWiki,
  onOpenAccount,
  trailingStart = null,
  profileNick: profileNickProp,
  profileAvatarUrl: profileAvatarUrlProp,
}: StatusBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [fetchedNick, setFetchedNick] = useState<string | null>(null);
  const [fetchedAvatarUrl, setFetchedAvatarUrl] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const wifiLevel = useMemo(() => randomFillLevel(), []);
  const batteryLevel = useMemo(() => randomFillLevel(), []);
  const profileOverride = profileNickProp !== undefined;
  const profileNick = profileOverride ? profileNickProp : fetchedNick;
  const liveAvatarUrl = useLiveAvatarUrl(
    profileNick ?? "",
    profileOverride
      ? (profileAvatarUrlProp ?? null)
      : fetchedAvatarUrl,
  );
  const profileAvatarUrl = profileNick ? liveAvatarUrl : null;

  useEffect(() => {
    if (profileOverride || !user) {
      if (!user && !profileOverride) {
        setFetchedNick(null);
        setFetchedAvatarUrl(null);
      }
      return;
    }
    let cancelled = false;
    fetchUserFacesMe()
      .then((me) => {
        if (cancelled) return;
        const nick = me.profile?.nick?.trim() || null;
        const avatarUrl = me.profile?.avatarUrl ?? null;
        setFetchedNick(nick);
        setFetchedAvatarUrl(avatarUrl);
        if (nick && avatarUrl) rememberAvatarUrl(nick, avatarUrl);
      })
      .catch(() => {
        if (cancelled) return;
        setFetchedNick(null);
        setFetchedAvatarUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [user, profileOverride]);

  useEffect(() => {
    if (!menuOpen) return;

    function onPointerDown(event: MouseEvent | PointerEvent) {
      if (!wrapRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (!user) setMenuOpen(false);
  }, [user]);

  const accountMenu = user ? (
    <div className={styles.account} ref={wrapRef}>
      <button
        type="button"
        className={styles.avatar}
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-controls={menuId}
        onClick={() => setMenuOpen((open) => !open)}
      >
        {profileNick ? (
          <img
            className={styles.avatarImg}
            src={profileAvatarUrl || playerAvatarUrl(profileNick)}
            alt=""
            width={28}
            height={28}
            loading="eager"
            onError={(e) => {
              e.currentTarget.style.display = "none";
              const parent = e.currentTarget.parentElement;
              if (parent && !parent.dataset.fallback) {
                parent.dataset.fallback = "1";
                parent.textContent = avatarLetter(profileNick);
              }
            }}
          />
        ) : (
          <span aria-hidden="true">{avatarInitials(user.email)}</span>
        )}
      </button>
      {menuOpen ? (
        <div
          id={menuId}
          className={styles.menu}
          role="menu"
          aria-label="Account"
        >
          <p className={styles.menuEmail}>{user.email}</p>
          <p className={styles.menuVersion} aria-label="App version">
            v{APP_VERSION}
          </p>
          <button
            type="button"
            className={styles.menuWiki}
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              onOpenAccount?.();
            }}
          >
            Account
          </button>
          <button
            type="button"
            className={styles.menuWiki}
            role="menuitem"
            onClick={() => {
              setMenuOpen(false);
              onOpenWiki?.();
            }}
          >
            Wiki
          </button>
          <button
            type="button"
            className={styles.menuLogout}
            role="menuitem"
            disabled={logoutBusy}
            aria-busy={logoutBusy}
            onClick={() => {
              if (logoutBusy) return;
              setMenuOpen(false);
              onLogout?.();
            }}
          >
            <BusyLabel
              busy={logoutBusy}
              idle="Log out"
              pending="Signing out…"
            />
          </button>
        </div>
      ) : null}
    </div>
  ) : null;

  return (
    <header className={styles.bar} role="banner">
      <div className={styles.leading}>
        {accountMenu}
        <div
          className={styles.clock}
          title={clockSynced ? "Game clock" : "Syncing game clock…"}
          aria-live="polite"
        >
          {clockLabel}
        </div>
      </div>
      <div className={styles.trailing}>
        {user ? trailingStart : null}
        <FakeWifiIcon level={wifiLevel} />
        <FakeBatteryIcon level={batteryLevel} />
      </div>
    </header>
  );
}

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { AuthUserPublic } from "@h4ck/shared";
import { APP_VERSION } from "../version";
import { BusyLabel } from "./Loading";
import styles from "./StatusBar.module.css";

interface StatusBarProps {
  clockLabel: string;
  clockSynced: boolean;
  user?: AuthUserPublic | null;
  onLogout?: () => void;
  logoutBusy?: boolean;
  trailingStart?: ReactNode;
  /** Heat / tracking 0–1 */
  tracking?: number | null;
  policeLocked?: boolean;
}

function avatarInitials(email: string): string {
  const local = email.split("@")[0] ?? email;
  const parts = local.split(/[._\-+]/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return local.slice(0, 2).toUpperCase() || "?";
}

/** Decorative Wi‑Fi glyph — placeholder for future shell meaning; no interaction. */
function FakeWifiIcon() {
  return (
    <span className={styles.wifi} aria-hidden="true" title="">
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
          opacity="0.35"
        />
        <path
          className={styles.wifiArc}
          d="M7.2 12.6c2.7-2.5 6.9-2.5 9.6 0"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          opacity="0.6"
        />
        <path
          className={styles.wifiArc}
          d="M9.8 15.5c1.3-1.1 3.1-1.1 4.4 0"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          opacity="0.85"
        />
        <circle cx="12" cy="18.2" r="1.35" fill="currentColor" />
      </svg>
    </span>
  );
}

function HeatBattery({
  tracking,
  policeLocked,
}: {
  tracking: number;
  policeLocked: boolean;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(tracking * 100)));
  return (
    <div
      className={styles.heat}
      data-locked={policeLocked ? "true" : "false"}
      data-level={pct >= 80 ? "high" : pct >= 45 ? "mid" : "low"}
      title={
        policeLocked ? "Police lock active" : `Heat ${pct}%`
      }
      aria-label={
        policeLocked
          ? `Police lock active, heat ${pct} percent`
          : `Heat ${pct} percent`
      }
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
    >
      <span className={styles.battery} aria-hidden="true">
        <span className={styles.batteryBody}>
          <span
            className={styles.batteryFill}
            style={{ width: `${pct}%` }}
          />
          <span className={styles.batteryPct}>{pct}%</span>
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
  trailingStart = null,
  tracking = null,
  policeLocked = false,
}: StatusBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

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

  return (
    <header className={styles.bar} role="banner">
      <div
        className={styles.clock}
        title={clockSynced ? "Game clock" : "Syncing game clock…"}
        aria-live="polite"
      >
        {clockLabel}
      </div>
      <div className={styles.trailing}>
        {user ? trailingStart : null}
        {user ? (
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
              <span aria-hidden="true">{avatarInitials(user.email)}</span>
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
        ) : null}
        <FakeWifiIcon />
        {user && tracking != null ? (
          <HeatBattery tracking={tracking} policeLocked={policeLocked} />
        ) : (
          <span className={styles.spacer} aria-hidden="true" />
        )}
      </div>
    </header>
  );
}

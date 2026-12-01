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
      <div className={styles.brand}>H4CK</div>
      <div
        className={styles.clock}
        title={clockSynced ? "Global game clock (UTC)" : "Syncing clock…"}
        aria-live="polite"
      >
        {clockLabel}
      </div>
      <div className={styles.trailing}>
        {user && tracking != null ? (
          <div
            className={styles.heat}
            data-locked={policeLocked ? "true" : "false"}
            title={
              policeLocked
                ? "Police lock active"
                : `Heat ${Math.round(tracking * 100)}%`
            }
            aria-label={
              policeLocked
                ? "Police lock active"
                : `Heat ${Math.round(tracking * 100)} percent`
            }
          >
            <span className={styles.heatLabel}>
              {policeLocked ? "LOCK" : "HEAT"}
            </span>
            <span className={styles.heatTrack} aria-hidden="true">
              <span
                className={styles.heatFill}
                style={{ width: `${Math.round(tracking * 100)}%` }}
              />
            </span>
          </div>
        ) : null}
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
        ) : (
          <span className={styles.spacer} aria-hidden="true" />
        )}
      </div>
    </header>
  );
}

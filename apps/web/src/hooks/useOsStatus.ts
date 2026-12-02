import { useCallback, useEffect, useRef, useState } from "react";
import type { OsStatusResponse } from "@h4ck/shared";
import { fetchOsStatus } from "../api/client";

const POLL_MS_IDLE = 30_000;
const POLL_MS_LOCKED = 4_000;

function isLocked(status: OsStatusResponse | null): boolean {
  if (!status?.policeLockUntil) return false;
  return new Date(status.policeLockUntil).getTime() > Date.now();
}

export function useOsStatus(enabled: boolean) {
  const [status, setStatus] = useState<OsStatusResponse | null>(null);
  const statusRef = useRef<OsStatusResponse | null>(null);

  const refresh = useCallback(async () => {
    if (!enabled) {
      statusRef.current = null;
      setStatus(null);
      return null;
    }
    const next = await fetchOsStatus();
    statusRef.current = next;
    setStatus(next);
    return next;
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      statusRef.current = null;
      setStatus(null);
      return;
    }

    let cancelled = false;
    let timer = 0;

    const loop = async () => {
      try {
        const next = await fetchOsStatus();
        if (cancelled) return;
        statusRef.current = next;
        setStatus(next);
      } catch {
        /* keep last known */
      } finally {
        if (cancelled) return;
        const delay = isLocked(statusRef.current)
          ? POLL_MS_LOCKED
          : POLL_MS_IDLE;
        timer = window.setTimeout(() => {
          void loop();
        }, delay);
      }
    };

    void loop();

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [enabled]);

  const policeLocked = isLocked(status);

  return {
    status,
    tracking: status?.tracking ?? 0,
    policeLockUntil: status?.policeLockUntil ?? null,
    policeLocked,
    refresh,
  };
}

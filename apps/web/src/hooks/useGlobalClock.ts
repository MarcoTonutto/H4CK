import { useEffect, useState } from "react";
import type { GlobalClock } from "@h4ck/shared";
import { fetchClock } from "../api/client";

function formatClock(date: Date): string {
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const mm = String(date.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm} UTC`;
}

/**
 * Syncs with server clock, then ticks locally using the offset.
 * Display always uses the game clock (UTC), never the device wall clock alone.
 */
export function useGlobalClock() {
  const [display, setDisplay] = useState<string>("--:-- UTC");
  const [synced, setSynced] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let offsetMs = 0;
    let cancelled = false;
    let tickId = 0;
    let refreshId = 0;

    async function sync() {
      try {
        const clock: GlobalClock = await fetchClock();
        if (cancelled) return;
        offsetMs = clock.epochMs - Date.now();
        setSynced(true);
        setError(null);
        setDisplay(formatClock(new Date(Date.now() + offsetMs)));
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Clock sync failed");
      }
    }

    void sync();
    refreshId = window.setInterval(() => void sync(), 60_000);
    tickId = window.setInterval(() => {
      setDisplay(formatClock(new Date(Date.now() + offsetMs)));
    }, 1_000);

    return () => {
      cancelled = true;
      window.clearInterval(tickId);
      window.clearInterval(refreshId);
    };
  }, []);

  return { display, synced, error };
}

import { useEffect, useState } from "react";
import type { GlobalClock } from "@h4ck/shared";
import { fetchClock } from "../api/client";

/**
 * Format the shared game clock as HH:MM with no timezone label.
 * Digits come from the server epoch fields (UTC components of the game timeline),
 * but the UI treats this as pure in-world time — not a real-world zone or DST clock.
 */
function formatGameClock(date: Date): string {
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const mm = String(date.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

/**
 * Syncs with authoritative `GET /api/clock`, then ticks locally with the offset.
 * Status-bar display is fictional game time (no "UTC" / zone labels).
 * Game-day boundaries still use the server midnight (00:00 on the shared timeline).
 */
export function useGlobalClock() {
  const [display, setDisplay] = useState<string>("--:--");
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
        setDisplay(formatGameClock(new Date(Date.now() + offsetMs)));
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Clock sync failed");
      }
    }

    void sync();
    refreshId = window.setInterval(() => void sync(), 60_000);
    tickId = window.setInterval(() => {
      setDisplay(formatGameClock(new Date(Date.now() + offsetMs)));
    }, 1_000);

    return () => {
      cancelled = true;
      window.clearInterval(tickId);
      window.clearInterval(refreshId);
    };
  }, []);

  return { display, synced, error };
}

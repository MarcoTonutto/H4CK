import { useEffect, useState } from "react";
import type { GlobalClock } from "@h4ck/shared";
import { fetchClock } from "../api/client";

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/**
 * Format the shared game clock as HH:MM with no timezone label.
 * Digits come from the server epoch fields (UTC components of the game timeline),
 * but the UI treats this as pure in-world time, not a real-world zone or DST clock.
 */
function formatGameClock(date: Date): string {
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const mm = String(date.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function formatGameClockWithSeconds(date: Date): string {
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const mm = String(date.getUTCMinutes()).padStart(2, "0");
  const ss = String(date.getUTCSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

/** English weekday + month day + year from game-timeline UTC components. */
function formatGameDate(date: Date): string {
  const weekday = WEEKDAYS[date.getUTCDay()] ?? "Sunday";
  const month = MONTHS[date.getUTCMonth()] ?? "January";
  const day = date.getUTCDate();
  const year = date.getUTCFullYear();
  return `${weekday}, ${month} ${day}, ${year}`;
}

export interface GlobalClockView {
  /** Status-bar HH:MM */
  display: string;
  /** Widget HH:MM:SS */
  timeWithSeconds: string;
  /** Widget English calendar line */
  dateLabel: string;
  /** YYYY-MM-DD game day (for seeding decorative widgets) */
  gameDayUtc: string;
  synced: boolean;
  error: string | null;
}

/**
 * Syncs with authoritative `GET /api/clock`, then ticks locally with the offset.
 * Status-bar display is fictional game time (no "UTC" / zone labels).
 * Game-day boundaries still use the server midnight (00:00 on the shared timeline).
 */
export function useGlobalClock(): GlobalClockView {
  const [display, setDisplay] = useState<string>("--:--");
  const [timeWithSeconds, setTimeWithSeconds] = useState<string>("--:--:--");
  const [dateLabel, setDateLabel] = useState<string>("");
  const [gameDayUtc, setGameDayUtc] = useState<string>("");
  const [synced, setSynced] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let offsetMs = 0;
    let cancelled = false;
    let tickId = 0;
    let refreshId = 0;

    function applyLocal(nowMs: number) {
      const date = new Date(nowMs + offsetMs);
      setDisplay(formatGameClock(date));
      setTimeWithSeconds(formatGameClockWithSeconds(date));
      setDateLabel(formatGameDate(date));
      const y = date.getUTCFullYear();
      const m = String(date.getUTCMonth() + 1).padStart(2, "0");
      const d = String(date.getUTCDate()).padStart(2, "0");
      setGameDayUtc(`${y}-${m}-${d}`);
    }

    async function sync() {
      try {
        const clock: GlobalClock = await fetchClock();
        if (cancelled) return;
        offsetMs = clock.epochMs - Date.now();
        setSynced(true);
        setError(null);
        applyLocal(Date.now());
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Clock sync failed");
      }
    }

    void sync();
    refreshId = window.setInterval(() => void sync(), 60_000);
    tickId = window.setInterval(() => {
      applyLocal(Date.now());
    }, 1_000);

    return () => {
      cancelled = true;
      window.clearInterval(tickId);
      window.clearInterval(refreshId);
    };
  }, []);

  return { display, timeWithSeconds, dateLabel, gameDayUtc, synced, error };
}

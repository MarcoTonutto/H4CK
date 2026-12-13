/**
 * Compact chat timestamp: day + short month + 24-hour clock.
 * CHOICE: en-GB style like "13 Dec 14:35" (never AM/PM).
 */
export function formatChatWhen(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "";
  try {
    const dayMonth = d.toLocaleString("en-GB", {
      day: "numeric",
      month: "short",
    });
    const time = d.toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    return `${dayMonth} ${time}`;
  } catch {
    return "";
  }
}

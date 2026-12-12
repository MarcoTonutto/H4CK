/**
 * Live nick → avatar URL map so StatusBar, UserFaces lists, and chat
 * refresh immediately when a profile avatar changes (no full page reload).
 */
import { useEffect, useState } from "react";
import { playerAvatarUrl } from "@h4ck/shared";

type Listener = () => void;

const byNickLower = new Map<string, string>();
const listeners = new Set<Listener>();

function nickKey(nick: string): string {
  return nick.trim().toLowerCase();
}

function notify(): void {
  for (const listener of listeners) listener();
}

/** Remember a resolved avatar URL for a nick (own or peer). */
export function rememberAvatarUrl(
  nick: string,
  avatarUrl: string | null | undefined,
): void {
  const key = nickKey(nick);
  if (!key || !avatarUrl) return;
  if (byNickLower.get(key) === avatarUrl) return;
  byNickLower.set(key, avatarUrl);
  notify();
}

/** Batch-remember from list rows / conversation peers. */
export function rememberAvatarUrls(
  rows: Array<{ nick: string; avatarUrl?: string | null }>,
): void {
  let changed = false;
  for (const row of rows) {
    const key = nickKey(row.nick);
    const url = row.avatarUrl?.trim();
    if (!key || !url) continue;
    if (byNickLower.get(key) === url) continue;
    byNickLower.set(key, url);
    changed = true;
  }
  if (changed) notify();
}

export function avatarUrlForNick(nick: string): string | null {
  const key = nickKey(nick);
  if (!key) return null;
  return byNickLower.get(key) ?? null;
}

export function subscribeAvatarCache(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Prefer live cache, then explicit prop, then deterministic nick fallback.
 */
export function resolveLiveAvatarUrl(
  nick: string,
  fallback?: string | null,
): string {
  return (
    avatarUrlForNick(nick) ||
    fallback?.trim() ||
    playerAvatarUrl(nick)
  );
}

/** React hook: re-renders when the cache entry for this nick changes. */
export function useLiveAvatarUrl(
  nick: string,
  fallback?: string | null,
): string {
  const [, setTick] = useState(0);
  useEffect(() => subscribeAvatarCache(() => setTick((n) => n + 1)), []);
  return resolveLiveAvatarUrl(nick, fallback);
}

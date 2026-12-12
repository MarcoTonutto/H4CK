/**
 * Fan-out for live syndicate Cipher messages to the header tray.
 */
import type { SyndicateChatMessage } from "@h4ck/shared";

type Listener = (message: SyndicateChatMessage) => void;

const listeners = new Set<Listener>();

export function publishSyndicateChatMessage(
  message: SyndicateChatMessage,
): void {
  for (const listener of listeners) listener(message);
}

export function subscribeSyndicateChatMessage(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

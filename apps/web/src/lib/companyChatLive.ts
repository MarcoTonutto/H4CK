/**
 * Fan-out for live company chat messages to the header tray.
 */
import type { CompanyChatMessage } from "@h4ck/shared";

type Listener = (message: CompanyChatMessage) => void;

const listeners = new Set<Listener>();

export function publishCompanyChatMessage(message: CompanyChatMessage): void {
  for (const listener of listeners) listener(message);
}

export function subscribeCompanyChatMessage(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

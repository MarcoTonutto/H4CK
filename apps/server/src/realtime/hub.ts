import type { WebSocket } from "ws";
import type { WsServerMessage } from "@h4ck/shared";

/** CHOICE: phone + desktop + a couple of stale reconnects. */
export const WS_MAX_SOCKETS_PER_ACCOUNT = 5;
/** CHOICE: chat JSON is tiny; 64 KiB stops huge frames. */
export const WS_MAX_PAYLOAD_BYTES = 64 * 1024;

/** In-process presence map: fine for single-node alpha; Redis pub/sub later. */
const socketsByAccount = new Map<string, Set<WebSocket>>();

export function registerSocket(accountId: string, socket: WebSocket): void {
  let set = socketsByAccount.get(accountId);
  if (!set) {
    set = new Set();
    socketsByAccount.set(accountId, set);
  }
  while (set.size >= WS_MAX_SOCKETS_PER_ACCOUNT) {
    const oldest = set.values().next().value;
    if (!oldest) break;
    set.delete(oldest);
    try {
      oldest.close(4000, "Too many connections");
    } catch {
      /* ignore */
    }
  }
  set.add(socket);
}

export function unregisterSocket(accountId: string, socket: WebSocket): void {
  const set = socketsByAccount.get(accountId);
  if (!set) return;
  set.delete(socket);
  if (set.size === 0) socketsByAccount.delete(accountId);
}

export function sendToAccount(
  accountId: string,
  payload: WsServerMessage,
): void {
  const set = socketsByAccount.get(accountId);
  if (!set) return;
  const raw = JSON.stringify(payload);
  for (const socket of set) {
    if (socket.readyState === socket.OPEN) {
      socket.send(raw);
    }
  }
}

export function closeAccountSockets(
  accountId: string,
  reason: "account closed" | "password changed" = "account closed",
): void {
  const set = socketsByAccount.get(accountId);
  if (!set) return;
  for (const socket of set) {
    try {
      socket.close(reason === "password changed" ? 4001 : 4000, reason);
    } catch {
      /* already closed */
    }
  }
  socketsByAccount.delete(accountId);
}

export function connectedAccountCount(): number {
  return socketsByAccount.size;
}

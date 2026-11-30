import type { WebSocket } from "ws";
import type { WsServerMessage } from "@h4ck/shared";

/** In-process presence map — fine for single-node alpha; Redis pub/sub later. */
const socketsByAccount = new Map<string, Set<WebSocket>>();

export function registerSocket(accountId: string, socket: WebSocket): void {
  let set = socketsByAccount.get(accountId);
  if (!set) {
    set = new Set();
    socketsByAccount.set(accountId, set);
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

export function connectedAccountCount(): number {
  return socketsByAccount.size;
}

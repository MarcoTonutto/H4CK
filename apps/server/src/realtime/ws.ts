import type { FastifyInstance } from "fastify";
import websocket from "@fastify/websocket";
import type { WsClientMessage } from "@h4ck/shared";
import { isWebSocketOriginAllowed } from "../auth/origin.js";
import { getUserBySessionToken } from "../auth/service.js";
import { COOKIE_NAME } from "../auth/session.js";
import { config } from "../config.js";
import { getGlobalClock } from "../clock.js";
import { SocialError } from "../social/errors.js";
import { sendMessage } from "../social/chat.js";
import {
  notifySyndicateChatRecipients,
  sendSyndicateChatMessage,
} from "../economy/syndicateChat.js";
import { sendCompanyChatMessage } from "../economy/companyChat.js";
import {
  listUnreadCatchup,
  notifyChatMessage,
} from "../notifications/service.js";
import {
  registerSocket,
  sendToAccount,
  unregisterSocket,
  WS_MAX_PAYLOAD_BYTES,
} from "./hub.js";

function parseCookieHeader(header: string | undefined): Record<string, string> {
  if (!header) return {};
  const out: Record<string, string> = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(value);
  }
  return out;
}

export async function registerWebSocket(app: FastifyInstance): Promise<void> {
  await app.register(websocket, {
    options: { maxPayload: WS_MAX_PAYLOAD_BYTES },
  });

  app.get(
    "/ws",
    {
      websocket: true,
      async preValidation(request, reply) {
        const originHeader = request.headers.origin;
        const origin = Array.isArray(originHeader)
          ? originHeader[0]
          : originHeader;
        if (!isWebSocketOriginAllowed(origin, config.corsOrigins)) {
          return reply.status(403).send({ error: "Forbidden origin" });
        }
      },
    },
    async (socket, request) => {
      const cookies = parseCookieHeader(request.headers.cookie);
      const token = cookies[COOKIE_NAME] ?? request.cookies?.[COOKIE_NAME];
      const user = await getUserBySessionToken(token);
      if (!user) {
        socket.send(JSON.stringify({ type: "error", error: "Unauthorized" }));
        socket.close();
        return;
      }

      registerSocket(user.id, socket);
      // A password reset between authentication and registration must also
      // close this connection.
      if (!(await getUserBySessionToken(token))) {
        unregisterSocket(user.id, socket);
        socket.close(4001, "password changed");
        return;
      }
      socket.send(
        JSON.stringify({ type: "ready", accountId: user.id } satisfies {
          type: "ready";
          accountId: string;
        }),
      );

      try {
        const catchup = await listUnreadCatchup(user.id, 5);
        socket.send(
          JSON.stringify({
            type: "notifications.catchup",
            notifications: catchup.notifications,
            unreadAlerts: catchup.unreadAlerts,
            unreadMessages: catchup.unreadMessages,
            unreadCount: catchup.unreadCount,
          }),
        );
      } catch {
        /* catch-up must not drop the socket */
      }

      socket.on("message", async (raw: Buffer | ArrayBuffer | Buffer[]) => {
        const bytes = Buffer.isBuffer(raw)
          ? raw.length
          : Array.isArray(raw)
            ? raw.reduce((n, part) => n + part.length, 0)
            : Buffer.byteLength(String(raw));
        if (bytes > WS_MAX_PAYLOAD_BYTES) {
          socket.send(
            JSON.stringify({ type: "error", error: "Message too large" }),
          );
          return;
        }
        let parsed: WsClientMessage;
        try {
          parsed = JSON.parse(String(raw)) as WsClientMessage;
        } catch {
          socket.send(JSON.stringify({ type: "error", error: "Invalid JSON" }));
          return;
        }

        try {
          if (!(await getUserBySessionToken(token))) {
            socket.close(4001, "password changed");
            return;
          }
          if (parsed.type === "ping") {
            const clock = getGlobalClock();
            socket.send(JSON.stringify({ type: "pong", nowUtc: clock.nowUtc }));
            return;
          }

          if (parsed.type === "chat.send") {
            const { message, peerId, peerMutedSender } = await sendMessage(
              user.id,
              parsed.conversationId,
              parsed.body,
            );
            socket.send(JSON.stringify({ type: "chat.sent", message }));
            if (!peerMutedSender) {
              sendToAccount(peerId, { type: "chat.message", message });
              await notifyChatMessage(peerId, {
                conversationId: message.conversationId,
                senderNick: message.senderNick,
                body: message.body,
                messageId: message.id,
              });
            }
            return;
          }

          if (parsed.type === "syndicate.chat.send") {
            const { message, recipientIds } = await sendSyndicateChatMessage(
              user.id,
              parsed.body,
            );
            socket.send(
              JSON.stringify({ type: "syndicate.chat.sent", message }),
            );
            for (const recipientId of recipientIds) {
              sendToAccount(recipientId, {
                type: "syndicate.chat.message",
                message,
              });
            }
            await notifySyndicateChatRecipients(recipientIds, message);
            return;
          }

          if (parsed.type === "company.chat.send") {
            const { message, recipientIds } = await sendCompanyChatMessage(
              user.id,
              parsed.body,
            );
            socket.send(JSON.stringify({ type: "company.chat.sent", message }));
            for (const recipientId of recipientIds) {
              sendToAccount(recipientId, {
                type: "company.chat.message",
                message,
              });
            }
            return;
          }

          socket.send(
            JSON.stringify({ type: "error", error: "Unknown message type" }),
          );
        } catch (err) {
          const msg =
            err instanceof SocialError
              ? err.message
              : err instanceof Error
                ? err.message
                : "Chat error";
          socket.send(JSON.stringify({ type: "error", error: msg }));
        }
      });

      socket.on("close", () => {
        unregisterSocket(user.id, socket);
      });
    },
  );
}

import type { FastifyReply, FastifyRequest } from "fastify";
import type { AuthUserPublic } from "@h4ck/shared";
import { config } from "../config.js";
import { getUserBySessionToken } from "./service.js";

export const COOKIE_NAME = "h4ck_session";

export function setSessionCookie(
  reply: FastifyReply,
  token: string,
): void {
  reply.setCookie(COOKIE_NAME, token, {
    path: "/",
    httpOnly: true,
    sameSite: config.sessionCookieSameSite,
    secure: config.sessionCookieSecure,
    maxAge: config.sessionTtlSeconds,
  });
}

export function clearSessionCookie(reply: FastifyReply): void {
  reply.clearCookie(COOKIE_NAME, { path: "/" });
}

export function readSessionToken(request: FastifyRequest): string | undefined {
  return request.cookies?.[COOKIE_NAME];
}

export async function requireUser(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<AuthUserPublic | null> {
  const user = await getUserBySessionToken(readSessionToken(request));
  if (!user) {
    reply.status(401).send({ error: "Unauthorized" });
    return null;
  }
  return user;
}

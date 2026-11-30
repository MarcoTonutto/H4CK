import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { config } from "../config.js";
import {
  destroySession,
  getUserBySessionToken,
  loginAccount,
  registerAccount,
} from "../auth/service.js";

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
});

const COOKIE_NAME = "h4ck_session";

function setSessionCookie(
  reply: { setCookie: (name: string, value: string, opts: object) => unknown },
  token: string,
) {
  reply.setCookie(COOKIE_NAME, token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: config.nodeEnv === "production",
    maxAge: config.sessionTtlSeconds,
  });
}

function clearSessionCookie(reply: {
  clearCookie: (name: string, opts: object) => unknown;
}) {
  reply.clearCookie(COOKIE_NAME, { path: "/" });
}

export async function authRoutes(app: FastifyInstance) {
  app.post("/api/auth/register", async (request, reply) => {
    const parsed = credentialsSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid email or password" });
    }

    try {
      const { user, sessionToken } = await registerAccount(
        parsed.data.email,
        parsed.data.password,
      );
      setSessionCookie(reply, sessionToken);
      return { user };
    } catch (err: unknown) {
      const status =
        err && typeof err === "object" && "statusCode" in err
          ? Number((err as { statusCode: number }).statusCode)
          : 500;
      const message =
        err instanceof Error ? err.message : "Registration failed";
      return reply.status(status).send({ error: message });
    }
  });

  app.post("/api/auth/login", async (request, reply) => {
    const parsed = credentialsSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: "Invalid email or password" });
    }

    try {
      const { user, sessionToken } = await loginAccount(
        parsed.data.email,
        parsed.data.password,
      );
      setSessionCookie(reply, sessionToken);
      return { user };
    } catch (err: unknown) {
      const status =
        err && typeof err === "object" && "statusCode" in err
          ? Number((err as { statusCode: number }).statusCode)
          : 500;
      const message = err instanceof Error ? err.message : "Login failed";
      return reply.status(status).send({ error: message });
    }
  });

  app.post("/api/auth/logout", async (request, reply) => {
    const token = request.cookies?.[COOKIE_NAME];
    await destroySession(token);
    clearSessionCookie(reply);
    return { ok: true };
  });

  app.get("/api/auth/me", async (request) => {
    const token = request.cookies?.[COOKIE_NAME];
    const user = await getUserBySessionToken(token);
    return { user };
  });

  /** OAuth extension points — not implemented in email/password stub */
  app.get("/api/auth/oauth/google", async (_request, reply) => {
    return reply.status(501).send({
      error: "Google OAuth not implemented yet",
      hook: "GET /api/auth/oauth/google",
    });
  });

  app.get("/api/auth/oauth/apple", async (_request, reply) => {
    return reply.status(501).send({
      error: "Apple OAuth not implemented yet",
      hook: "GET /api/auth/oauth/apple",
    });
  });
}

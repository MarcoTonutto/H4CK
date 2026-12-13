import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import { INVALID_INVITE_CODE_MESSAGE } from "@h4ck/shared";
import {
  AUTH_GENERIC_ERROR,
  destroySession,
  getUserBySessionToken,
  loginAccount,
  registerAccount,
} from "../auth/service.js";
import {
  AuthRateLimitError,
  assertLoginNotLimited,
  assertRegisterNotLimited,
  recordLoginFailure,
  recordLoginSuccess,
} from "../auth/rateLimit.js";
import { isInvalidInviteError } from "../auth/invites.js";
import {
  clearSessionCookie,
  COOKIE_NAME,
  readSessionToken,
  setSessionCookie,
} from "../auth/session.js";
import { config } from "../config.js";
import { markAttendanceAndPay } from "../economy/salary.js";

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
});

const registerSchema = credentialsSchema.extend({
  inviteCode: z.string().max(256).optional(),
});

function sendRateLimited(
  reply: FastifyReply,
  err: AuthRateLimitError,
): FastifyReply {
  return reply
    .status(429)
    .header("Retry-After", String(err.retryAfterSeconds))
    .send({ error: err.message });
}

export async function authRoutes(app: FastifyInstance) {
  app.get("/api/auth/registration", async () => {
    return { registrationMode: config.registrationMode };
  });

  app.post("/api/auth/register", async (request, reply) => {
    const parsed = registerSchema.safeParse(request.body);
    const email = parsed.success ? parsed.data.email : "";
    try {
      await assertRegisterNotLimited(request.ip, email);
    } catch (err) {
      if (err instanceof AuthRateLimitError) {
        return sendRateLimited(reply, err);
      }
      throw err;
    }
    if (!parsed.success) {
      return reply.status(400).send({ error: AUTH_GENERIC_ERROR });
    }

    try {
      const { user, sessionToken } = await registerAccount(
        parsed.data.email,
        parsed.data.password,
        {
          inviteCode: parsed.data.inviteCode,
          clientIp: request.ip,
        },
      );
      setSessionCookie(reply, sessionToken);
      await markAttendanceAndPay(user.id);
      return { user };
    } catch (err: unknown) {
      if (isInvalidInviteError(err)) {
        return reply.status(400).send({ error: INVALID_INVITE_CODE_MESSAGE });
      }
      const status =
        err && typeof err === "object" && "statusCode" in err
          ? Number((err as { statusCode: number }).statusCode)
          : 500;
      const message =
        err instanceof Error ? err.message : "Registration failed";
      if (status === 429) {
        return reply.status(429).send({ error: message });
      }
      const clientStatus = status === 409 ? 400 : status;
      const clientMessage =
        clientStatus === 400 || clientStatus === 401
          ? AUTH_GENERIC_ERROR
          : message;
      return reply.status(clientStatus).send({ error: clientMessage });
    }
  });

  app.post("/api/auth/login", async (request, reply) => {
    const parsed = credentialsSchema.safeParse(request.body);
    const email = parsed.success ? parsed.data.email : "";
    try {
      await assertLoginNotLimited(request.ip, email);
    } catch (err) {
      if (err instanceof AuthRateLimitError) {
        return sendRateLimited(reply, err);
      }
      throw err;
    }
    if (!parsed.success) {
      await recordLoginFailure(request.ip, "invalid-form");
      return reply.status(400).send({ error: AUTH_GENERIC_ERROR });
    }

    try {
      const { user, sessionToken } = await loginAccount(
        parsed.data.email,
        parsed.data.password,
      );
      await recordLoginSuccess(parsed.data.email);
      setSessionCookie(reply, sessionToken);
      // Authoritative full salary claim for the current UTC game day
      await markAttendanceAndPay(user.id);
      return { user };
    } catch (err: unknown) {
      const status =
        err && typeof err === "object" && "statusCode" in err
          ? Number((err as { statusCode: number }).statusCode)
          : 500;
      if (status === 401 || status === 400) {
        await recordLoginFailure(request.ip, parsed.data.email);
        return reply.status(401).send({ error: AUTH_GENERIC_ERROR });
      }
      const message = err instanceof Error ? err.message : "Login failed";
      return reply.status(status).send({ error: message });
    }
  });

  app.post("/api/auth/logout", async (request, reply) => {
    const token = readSessionToken(request);
    await destroySession(token);
    clearSessionCookie(reply);
    return { ok: true };
  });

  app.get("/api/auth/me", async (request) => {
    const token = request.cookies?.[COOKIE_NAME];
    const user = await getUserBySessionToken(token);
    if (user) {
      // Returning with a valid session counts as attendance for salary day
      await markAttendanceAndPay(user.id);
    }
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

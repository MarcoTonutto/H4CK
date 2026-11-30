import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  destroySession,
  getUserBySessionToken,
  loginAccount,
  registerAccount,
} from "../auth/service.js";
import {
  clearSessionCookie,
  COOKIE_NAME,
  readSessionToken,
  setSessionCookie,
} from "../auth/session.js";
import { markAttendanceAndPay } from "../economy/salary.js";

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
});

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
      await markAttendanceAndPay(user.id);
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
      // Authoritative full salary claim for the current UTC game day
      await markAttendanceAndPay(user.id);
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

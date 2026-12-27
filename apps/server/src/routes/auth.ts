import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import {
  ACCOUNT_DELETE_CONFIRM_PHRASE,
  INVALID_INVITE_CODE_MESSAGE,
  LEGAL_ACCEPTANCE_REQUIRED_MESSAGE,
} from "@h4ck/shared";
import { deleteOwnAccount } from "../auth/anonymize.js";
import { sendAccountEmail } from "../auth/accountEmail.js";
import { requireAccountEmailSettings } from "../auth/accountEmailDelivery.js";
import { accountEmailRoutes } from "./accountEmail.js";
import { parseRegisterBody } from "../auth/registerValidation.js";
import {
  AUTH_GENERIC_ERROR,
  destroySession,
  dismissAlphaWelcome,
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
import { requireUser } from "../auth/session.js";

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
});

function isLegalAcceptanceError(err: unknown): boolean {
  return (
    err instanceof Error &&
    err.message === LEGAL_ACCEPTANCE_REQUIRED_MESSAGE
  );
}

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
  await app.register(accountEmailRoutes);

  app.get("/api/auth/registration", async () => {
    return { registrationMode: config.registrationMode };
  });

  app.post("/api/auth/register", async (request, reply) => {
    const parsed = parseRegisterBody(request.body);
    const email = parsed.ok ? parsed.data.email : "";
    try {
      await assertRegisterNotLimited(request.ip, email);
    } catch (err) {
      if (err instanceof AuthRateLimitError) {
        return sendRateLimited(reply, err);
      }
      throw err;
    }
    if (!parsed.ok) {
      return reply.status(400).send({ error: parsed.error });
    }
    if (parsed.data.acceptLegal !== true) {
      return reply
        .status(400)
        .send({ error: LEGAL_ACCEPTANCE_REQUIRED_MESSAGE });
    }

    try {
      const settings = requireAccountEmailSettings();
      await registerAccount(parsed.data.email, parsed.data.password, {
        inviteCode: parsed.data.inviteCode,
        clientIp: request.ip,
        acceptLegal: true,
        requireEmailConfirmation: true,
      });
      try {
        await sendAccountEmail(
          parsed.data.email,
          "email_confirmation",
          settings,
        );
      } catch {
        request.log.error("Confirmation email delivery failed after registration.");
        return reply.status(201).send({
          confirmationRequired: true,
          message:
            "Your account was created, but the confirmation email could not be sent. Request a new confirmation email.",
        });
      }
      return reply.status(201).send({
        confirmationRequired: true,
        message:
          "Check your email and open the confirmation link. Then log in to start playing.",
      });
    } catch (err: unknown) {
      if (isInvalidInviteError(err)) {
        return reply.status(400).send({ error: INVALID_INVITE_CODE_MESSAGE });
      }
      if (isLegalAcceptanceError(err)) {
        return reply
          .status(400)
          .send({ error: LEGAL_ACCEPTANCE_REQUIRED_MESSAGE });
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
    const rawBody =
      request.body && typeof request.body === "object"
        ? {
            ...(request.body as Record<string, unknown>),
            email:
              typeof (request.body as { email?: unknown }).email === "string"
                ? (request.body as { email: string }).email.trim()
                : (request.body as { email?: unknown }).email,
          }
        : request.body;
    const parsed = credentialsSchema.safeParse(rawBody);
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

  const deleteOwnSchema = z.object({
    password: z.string().min(1).max(128),
    confirmPhrase: z.string().min(1).max(64),
  });

  app.post("/api/account/delete", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    const parsed = deleteOwnSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: `Type ${ACCOUNT_DELETE_CONFIRM_PHRASE} to confirm.`,
      });
    }
    try {
      await deleteOwnAccount(
        user.id,
        parsed.data.password,
        parsed.data.confirmPhrase,
      );
      clearSessionCookie(reply);
      return { ok: true };
    } catch (err: unknown) {
      const status =
        err && typeof err === "object" && "statusCode" in err
          ? Number((err as { statusCode: number }).statusCode)
          : 500;
      const message =
        err instanceof Error ? err.message : "Could not close the account";
      return reply.status(status).send({ error: message });
    }
  });

  app.post("/api/account/welcome/dismiss", async (request, reply) => {
    const user = await requireUser(request, reply);
    if (!user) return;
    await dismissAlphaWelcome(user.id);
    return { ok: true as const };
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

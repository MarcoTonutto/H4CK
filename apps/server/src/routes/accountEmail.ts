import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  confirmAccountEmail,
  queueAccountEmail,
  resetAccountPassword,
} from "../auth/accountEmail.js";
import {
  requireAccountEmailSettings,
  type AccountEmailPurpose,
} from "../auth/accountEmailDelivery.js";
import {
  AuthRateLimitError,
  assertAccountEmailNotLimited,
} from "../auth/rateLimit.js";

const emailSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
});
const tokenSchema = z.string().min(1).max(256);

export const PASSWORD_RESET_REQUEST_MESSAGE =
  "If this email belongs to an account, you will receive a link to reset your password.";
export const CONFIRMATION_REQUEST_MESSAGE =
  "If this email belongs to an account waiting for confirmation, you will receive a confirmation link.";

function errorStatus(err: unknown): number {
  return err && typeof err === "object" && "statusCode" in err
    ? Number((err as { statusCode: number }).statusCode)
    : 500;
}

export async function accountEmailRoutes(app: FastifyInstance) {
  const requests: Array<{
    path: string;
    purpose: AccountEmailPurpose;
    message: string;
  }> = [
    {
      path: "/api/auth/password/forgot",
      purpose: "password_reset",
      message: PASSWORD_RESET_REQUEST_MESSAGE,
    },
    {
      path: "/api/auth/email/resend",
      purpose: "email_confirmation",
      message: CONFIRMATION_REQUEST_MESSAGE,
    },
  ];

  for (const item of requests) {
    app.post(item.path, async (request, reply) => {
      const parsed = emailSchema.safeParse(request.body);
      try {
        await assertAccountEmailNotLimited(
          item.purpose,
          request.ip,
          parsed.success ? parsed.data.email : "",
        );
      } catch (err) {
        if (err instanceof AuthRateLimitError) {
          return reply
            .status(429)
            .header("Retry-After", String(err.retryAfterSeconds))
            .send({ error: err.message });
        }
        throw err;
      }
      if (!parsed.success) {
        return reply
          .status(400)
          .send({ error: "Enter a valid email address." });
      }
      try {
        const settings = requireAccountEmailSettings();
        queueAccountEmail(parsed.data.email, item.purpose, settings);
        return { message: item.message };
      } catch (err) {
        const status = errorStatus(err);
        if (status === 503 && err instanceof Error) {
          return reply.status(503).send({ error: err.message });
        }
        throw err;
      }
    });
  }

  app.post("/api/auth/email/confirm", async (request, reply) => {
    const parsed = z.object({ token: tokenSchema }).safeParse(request.body);
    if (!parsed.success) {
      return reply
        .status(400)
        .send({
          error: "This link is invalid or has expired. Request a new email.",
        });
    }
    try {
      await confirmAccountEmail(parsed.data.token);
      return { message: "Your email is confirmed. You can now log in." };
    } catch (err) {
      if (errorStatus(err) === 400 && err instanceof Error) {
        return reply.status(400).send({ error: err.message });
      }
      throw err;
    }
  });

  app.post("/api/auth/password/reset", async (request, reply) => {
    const parsed = z
      .object({
        token: tokenSchema,
        password: z.string().min(8).max(128),
      })
      .safeParse(request.body);
    if (!parsed.success) {
      const invalidToken = parsed.error.issues.some(
        (issue) => issue.path[0] === "token",
      );
      return reply.status(400).send({
        error: invalidToken
          ? "This link is invalid or has expired. Request a new email."
          : "Password must be 8 to 128 characters.",
      });
    }
    try {
      await resetAccountPassword(parsed.data.token, parsed.data.password);
      return {
        message:
          "Your password has been changed. Previous sessions are closed. Log in with your new password.",
      };
    } catch (err) {
      if (errorStatus(err) === 400 && err instanceof Error) {
        return reply.status(400).send({ error: err.message });
      }
      throw err;
    }
  });
}

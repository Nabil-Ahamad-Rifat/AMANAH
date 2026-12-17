import "server-only";

import { createHmac } from "node:crypto";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { MongoClient } from "mongodb";
import { hash, verify } from "@node-rs/argon2";
import { APIError, betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import nodemailer from "nodemailer";
import {
  loginFailureLockoutMs,
  loginFailureWindowMs,
  loginFailureMaxAttempts,
} from "@/lib/auth/login-abuse-policy";
import { getServerEnvironment } from "@/lib/server/environment";
import { logSecurityEvent } from "@/lib/server/security-audit";

const environment = getServerEnvironment();
export const authMongoClient = new MongoClient(environment.MONGODB_URI, {
  maxPoolSize: 10,
});
export const authDatabase = authMongoClient.db(environment.MONGODB_DATABASE);
const loginFailures = authDatabase.collection<{
  _id: string;
  failedAttempts: number;
  windowStartedAt: Date;
  lockedUntil: Date | null;
  expiresAt: Date;
}>("loginFailures");
let loginFailuresTtlIndex: Promise<string> | undefined;

function getLoginFailureKey(email: string): string {
  return createHmac("sha256", environment.BETTER_AUTH_SECRET)
    .update(email.trim().toLowerCase())
    .digest("hex");
}

async function ensureLoginFailuresTtlIndex(): Promise<void> {
  if (!loginFailuresTtlIndex) {
    loginFailuresTtlIndex = loginFailures.createIndex(
      { expiresAt: 1 },
      { expireAfterSeconds: 0 },
    );
  }
  await loginFailuresTtlIndex;
}

async function isLoginAccountLocked(email: string): Promise<boolean> {
  await ensureLoginFailuresTtlIndex();
  const account = await loginFailures.findOne(
    { _id: getLoginFailureKey(email) },
    { projection: { lockedUntil: 1 } },
  );
  return (
    account?.lockedUntil instanceof Date && account.lockedUntil > new Date()
  );
}

async function recordLoginFailure(email: string): Promise<void> {
  await ensureLoginFailuresTtlIndex();
  const now = new Date();
  const windowMs = loginFailureWindowMs;
  const nextCount = {
    $add: [
      {
        $cond: [
          {
            $or: [
              { $eq: [{ $type: "$windowStartedAt" }, "missing"] },
              {
                $lte: ["$windowStartedAt", new Date(now.getTime() - windowMs)],
              },
            ],
          },
          0,
          { $ifNull: ["$failedAttempts", 0] },
        ],
      },
      1,
    ],
  };
  await loginFailures.findOneAndUpdate(
    { _id: getLoginFailureKey(email) },
    [
      {
        $set: {
          windowStartedAt: {
            $cond: [
              {
                $or: [
                  { $eq: [{ $type: "$windowStartedAt" }, "missing"] },
                  {
                    $lte: [
                      "$windowStartedAt",
                      new Date(now.getTime() - windowMs),
                    ],
                  },
                ],
              },
              now,
              "$windowStartedAt",
            ],
          },
          failedAttempts: nextCount,
          lockedUntil: {
            $cond: [
              { $gte: [nextCount, loginFailureMaxAttempts] },
              new Date(now.getTime() + loginFailureLockoutMs),
              null,
            ],
          },
          expiresAt: new Date(now.getTime() + 2 * windowMs),
        },
      },
    ],
    { upsert: true, returnDocument: "after" },
  );
}

async function clearLoginFailures(email: string): Promise<void> {
  await ensureLoginFailuresTtlIndex();
  await loginFailures.deleteOne({ _id: getLoginFailureKey(email) });
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

async function sendPasswordResetEmail(data: {
  user: { id: string; name: string; email: string };
  url: string;
}): Promise<void> {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM } =
    environment;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASSWORD || !SMTP_FROM) {
    throw new Error("SMTP is not configured for password reset delivery");
  }

  const transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_PORT === 465,
    requireTLS: SMTP_PORT !== 465,
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
  });
  const safeName = escapeHtml(data.user.name);
  const safeUrl = escapeHtml(data.url);
  const result = await transporter.sendMail({
    from: SMTP_FROM,
    to: data.user.email,
    subject: "Reset your AMANAH password",
    text: `Hello ${data.user.name},\n\nUse this link within 15 minutes to reset your password:\n${data.url}\n\nIf you did not request this, you can ignore this email.`,
    html: `<p>Hello ${safeName},</p><p>Use this link within 15 minutes to reset your password:</p><p><a href="${safeUrl}">Reset password</a></p><p>If you did not request this, you can ignore this email.</p>`,
  });
  if (result.accepted.length === 0) {
    throw new Error("SMTP server did not accept the password reset email");
  }

  logSecurityEvent("password_reset_requested", { actorId: data.user.id });
}

export const auth = betterAuth({
  appName: "AMANAH",
  baseURL: environment.APP_ORIGIN,
  secret: environment.BETTER_AUTH_SECRET,
  database: mongodbAdapter(authDatabase, {
    client: authMongoClient,
    transaction: environment.APP_ENVIRONMENT === "production",
  }),
  trustedOrigins: [environment.APP_ORIGIN],
  advanced: {
    useSecureCookies: environment.APP_ENVIRONMENT === "production",
    defaultCookieAttributes: {
      httpOnly: true,
      secure: environment.APP_ENVIRONMENT === "production",
      sameSite: "lax",
      path: "/",
    },
  },
  emailAndPassword: {
    enabled: true,
    revokeSessionsOnPasswordReset: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    resetPasswordTokenExpiresIn: 15 * 60,
    sendResetPassword: sendPasswordResetEmail,
    onPasswordReset: async ({ user }) => {
      logSecurityEvent("password_reset_completed", { actorId: user.id });
    },
    password: {
      hash: (password) =>
        hash(password, {
          algorithm: 2,
          memoryCost: 19456,
          timeCost: 2,
          parallelism: 1,
        }),
      verify: ({ hash: encodedHash, password }) =>
        verify(encodedHash, password),
    },
  },
  session: {
    expiresIn: 60 * 30,
    updateAge: 60 * 5,
    freshAge: 60 * 5,
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 10,
    storage: "database",
    customRules: {
      "/sign-in/email": { window: 15 * 60, max: 5 },
      "/request-password-reset": { window: 60 * 60, max: 3 },
      "/reset-password": { window: 15 * 60, max: 5 },
      "/two-factor/verify-totp": { window: 5 * 60, max: 5 },
      "/two-factor/verify-otp": { window: 5 * 60, max: 5 },
      "/two-factor/verify-backup-code": { window: 5 * 60, max: 5 },
    },
  },
  user: {
    additionalFields: {
      role: {
        type: "string",
        required: true,
        defaultValue: "customer",
        input: false,
      },
    },
  },
  databaseHooks: {
    session: {
      create: {
        before: async (session) => ({
          data: {
            expiresAt: new Date(
              Math.min(
                session.expiresAt.getTime(),
                session.createdAt.getTime() + 8 * 60 * 60 * 1000,
              ),
            ),
          },
        }),
        after: async (session) => {
          logSecurityEvent("authentication_succeeded", {
            actorId: session.userId,
          });
        },
      },
      update: {
        before: async (session) => {
          const current = await authDatabase
            .collection<{ _id: string; createdAt: Date }>("session")
            .findOne({ _id: session.id }, { projection: { createdAt: 1 } });
          if (!current) {
            return false;
          }

          const absoluteExpiry =
            current.createdAt.getTime() + 8 * 60 * 60 * 1000;
          const requestedExpiry =
            session.expiresAt?.getTime() ?? absoluteExpiry;
          return {
            data: {
              expiresAt: new Date(Math.min(requestedExpiry, absoluteExpiry)),
            },
          };
        },
      },
      delete: {
        after: async (session) => {
          logSecurityEvent("session_revoked", { actorId: session.userId });
        },
      },
    },
  },
  onAPIError: {
    onError: (error) => {
      logSecurityEvent("auth_api_error", {
        errorName: error instanceof Error ? error.name : "UnknownError",
      });
    },
    hooks: {
      before: createAuthMiddleware({}, async (context) => {
        if (
          context.path === "/sign-in/email" &&
          typeof context.body?.email === "string" &&
          (await isLoginAccountLocked(context.body.email))
        ) {
          throw new APIError("TOO_MANY_REQUESTS", {
            message: "Too many sign-in attempts. Try again later.",
          });
        }
      }),
      after: createAuthMiddleware({}, async (context) => {
        if (
          context.path !== "/sign-in/email" ||
          typeof context.body?.email !== "string"
        ) {
          return;
        }

        if (context.context.returned instanceof APIError) {
          await recordLoginFailure(context.body.email);
          logSecurityEvent("login_failed", {});
        } else {
          await clearLoginFailures(context.body.email);
        }
      }),
    },
  },
  plugins: [
    twoFactor({
      issuer: "AMANAH",
      accountLockout: {
        enabled: true,
        maxFailedAttempts: 5,
        durationSeconds: 15 * 60,
      },
    }),
    nextCookies(),
  ],
});

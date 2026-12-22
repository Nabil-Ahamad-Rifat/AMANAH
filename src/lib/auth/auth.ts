import "server-only";

import { MongoClient } from "mongodb";
import {
  betterAuth,
  type Auth,
  type BetterAuthOptions,
} from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import { emailOTP } from "better-auth/plugins";
import { nextCookies } from "better-auth/next-js";
import { randomBytes } from "node:crypto";
import { getServerEnvironment } from "@/lib/server/environment";
import { sendSignInCode } from "@/lib/auth/mailer";

type AuthRuntime = {
  client?: MongoClient;
  secret?: string;
  auth?: Auth<BetterAuthOptions>;
};

const globalForAuth = globalThis as typeof globalThis & {
  amanahAuthRuntime?: AuthRuntime;
};

const runtime: AuthRuntime =
  globalForAuth.amanahAuthRuntime ??
  (globalForAuth.amanahAuthRuntime = {});

function getAuthSecret(): string {
  if (process.env.BETTER_AUTH_SECRET) {
    if (process.env.BETTER_AUTH_SECRET.length < 32) {
      throw new Error("BETTER_AUTH_SECRET must be at least 32 characters.");
    }
    return process.env.BETTER_AUTH_SECRET;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("BETTER_AUTH_SECRET must be configured in production.");
  }

  runtime.secret ??= randomBytes(32).toString("base64url");
  return runtime.secret;
}

function createAuth(): Auth<BetterAuthOptions> {
  const environment = getServerEnvironment();
  const client: MongoClient =
    runtime.client ??
    (runtime.client = new MongoClient(environment.MONGODB_URI, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 5_000,
      connectTimeoutMS: 10_000,
    }));

  const options: BetterAuthOptions = {
    appName: "AMANAH",
    baseURL: environment.APP_ORIGIN,
    secret: getAuthSecret(),
    trustedOrigins: [environment.APP_ORIGIN],
    database: mongodbAdapter(
      client.db(environment.MONGODB_DATABASE),
      { client },
    ),
    emailAndPassword: { enabled: false },
    session: {
      expiresIn: 60 * 60 * 12,
      updateAge: 60 * 60,
    },
    advanced: {
      defaultCookieAttributes: {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
      },
    },
    plugins: [
      emailOTP({
        expiresIn: 300,
        allowedAttempts: 5,
        disableSignUp: false,
        storeOTP: "hashed",
        rateLimit: { window: 60, max: 3 },
        async sendVerificationOTP({ email, otp, type }) {
          if (type !== "sign-in") {
            throw new Error("Only email sign-in verification is enabled.");
          }
          await sendSignInCode(email, otp);
        },
      }),
      nextCookies(),
    ],
  };
  return betterAuth(options);
}

export function getAuth(): Auth<BetterAuthOptions> {
  if (!runtime.auth) runtime.auth = createAuth();
  return runtime.auth;
}

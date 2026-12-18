import { z } from "zod";

const appOriginSchema = z
  .string()
  .url()
  .refine((value) => {
    const url = new URL(value);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      url.origin === value
    );
  }, "APP_ORIGIN must be an HTTP(S) origin without a path");

const mongoEnvironmentSchema = z.enum(["development", "test", "production"]);

const mongoUriSchema = z
  .string()
  .min(1)
  .refine(
    (value) => /^mongodb(?:\+srv)?:\/\//.test(value),
    "MONGODB_URI must use mongodb:// or mongodb+srv://",
  )
  .refine((value) => {
    if (!URL.canParse(value)) {
      return false;
    }

    const uri = new URL(value);
    const isLocalHost = ["localhost", "127.0.0.1", "[::1]"].includes(
      uri.hostname,
    );
    const tlsSettings = [
      ...uri.searchParams.getAll("tls"),
      ...uri.searchParams.getAll("ssl"),
    ];
    const tlsEnabled =
      tlsSettings.length === 0
        ? value.startsWith("mongodb+srv://")
        : tlsSettings.every((setting) =>
            ["true", "1"].includes(setting.toLowerCase()),
          );

    return isLocalHost || tlsEnabled;
  }, "MONGODB_URI must use TLS for remote hosts");

const smtpFields = {
  SMTP_HOST: z.string().min(1).optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional(),
  SMTP_USER: z.string().min(1).optional(),
  SMTP_PASSWORD: z.string().min(1).optional(),
  SMTP_FROM: z.string().email().optional(),
};

const cloudinaryFields = {
  CLOUDINARY_CLOUD_NAME: z
    .string()
    .regex(/^[a-z0-9-]{1,64}$/u)
    .optional(),
  CLOUDINARY_API_KEY: z.string().min(1).optional(),
  CLOUDINARY_API_SECRET: z.string().min(1).optional(),
};

const turnstileFields = {
  TURNSTILE_SECRET_KEY: z.string().min(32).optional(),
  TURNSTILE_VERIFY_URL: z.string().url().optional(),
};

const environmentSchema = z
  .object({
    APP_ENVIRONMENT: mongoEnvironmentSchema,
    APP_ORIGIN: appOriginSchema,
    BETTER_AUTH_SECRET: z
      .string()
      .min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
    ...smtpFields,
    ...cloudinaryFields,
    ...turnstileFields,
    INVENTORY_CRON_SECRET: z.string().min(32).optional(),
    ORDER_IDEMPOTENCY_SECRET: z.string().min(32).optional(),
    MONGODB_DATABASE: z.string().min(1),
    MONGODB_URI: mongoUriSchema,
    HSTS_ENABLED: z.enum(["true", "false"]).default("false"),
  })
  .superRefine((environment, context) => {
    const expectedDatabase = `ecommerce_${environment.APP_ENVIRONMENT}`;

    if (environment.MONGODB_DATABASE !== expectedDatabase) {
      context.addIssue({
        code: "custom",
        path: ["MONGODB_DATABASE"],
        message: "MONGODB_DATABASE must match APP_ENVIRONMENT",
      });
    }

    if (
      environment.APP_ENVIRONMENT === "production" &&
      (!URL.canParse(environment.APP_ORIGIN) ||
        new URL(environment.APP_ORIGIN).protocol !== "https:")
    ) {
      context.addIssue({
        code: "custom",
        path: ["APP_ORIGIN"],
        message: "Production APP_ORIGIN must use HTTPS",
      });
    }

    if (
      environment.HSTS_ENABLED === "true" &&
      environment.APP_ENVIRONMENT !== "production"
    ) {
      context.addIssue({
        code: "custom",
        path: ["HSTS_ENABLED"],
        message: "HSTS_ENABLED is only valid in production",
      });
    }

    const smtpVariables = Object.keys(
      smtpFields,
    ) as (keyof typeof smtpFields)[];
    const configuredSmtpVariables = smtpVariables.filter(
      (variable) => environment[variable] !== undefined,
    );
    if (
      configuredSmtpVariables.length > 0 &&
      configuredSmtpVariables.length !== smtpVariables.length
    ) {
      for (const variable of smtpVariables) {
        if (environment[variable] === undefined) {
          context.addIssue({
            code: "custom",
            path: [variable],
            message: "All SMTP variables must be configured together",
          });
        }
      }
    }

    if (
      environment.APP_ENVIRONMENT === "production" &&
      configuredSmtpVariables.length !== smtpVariables.length
    ) {
      context.addIssue({
        code: "custom",
        path: ["SMTP_HOST"],
        message: "SMTP configuration is required in production",
      });
    }

    const cloudinaryVariables = Object.keys(
      cloudinaryFields,
    ) as (keyof typeof cloudinaryFields)[];
    const configuredCloudinaryVariables = cloudinaryVariables.filter(
      (variable) => environment[variable] !== undefined,
    );
    if (
      configuredCloudinaryVariables.length > 0 &&
      configuredCloudinaryVariables.length !== cloudinaryVariables.length
    ) {
      for (const variable of cloudinaryVariables) {
        if (environment[variable] === undefined) {
          context.addIssue({
            code: "custom",
            path: [variable],
            message: "All Cloudinary variables must be configured together",
          });
        }
      }
    }

    if (
      environment.APP_ENVIRONMENT === "production" &&
      configuredCloudinaryVariables.length !== cloudinaryVariables.length
    ) {
      context.addIssue({
        code: "custom",
        path: ["CLOUDINARY_CLOUD_NAME"],
        message: "Cloudinary configuration is required in production",
      });
    }

    if (
      environment.APP_ENVIRONMENT === "production" &&
      environment.INVENTORY_CRON_SECRET === undefined
    ) {
      context.addIssue({
        code: "custom",
        path: ["INVENTORY_CRON_SECRET"],
        message:
          "Inventory reservation expiry secret is required in production",
      });
    }

    if (
      environment.APP_ENVIRONMENT === "production" &&
      environment.ORDER_IDEMPOTENCY_SECRET === undefined
    ) {
      context.addIssue({
        code: "custom",
        path: ["ORDER_IDEMPOTENCY_SECRET"],
        message: "Order idempotency HMAC secret is required in production",
      });
    }

    if (
      environment.APP_ENVIRONMENT === "production" &&
      environment.TURNSTILE_SECRET_KEY === undefined
    ) {
      context.addIssue({
        code: "custom",
        path: ["TURNSTILE_SECRET_KEY"],
        message: "Turnstile CAPTCHA secret is required in production",
      });
    }
  });

export type ServerEnvironment = z.infer<typeof environmentSchema>;

export class EnvironmentConfigurationError extends Error {
  constructor(readonly invalidVariables: string[]) {
    super(
      `Invalid server environment configuration: ${invalidVariables.join(", ")}`,
    );
    this.name = "EnvironmentConfigurationError";
  }
}

export function parseServerEnvironment(
  values: Record<string, string | undefined>,
): ServerEnvironment {
  const parsed = environmentSchema.safeParse(values);

  if (!parsed.success) {
    const invalidNames = [
      ...new Set(parsed.error.issues.map((issue) => issue.path.join("."))),
    ];

    throw new EnvironmentConfigurationError(invalidNames);
  }

  const nodeEnvironment = values.NODE_ENV;
  if (
    nodeEnvironment &&
    mongoEnvironmentSchema.safeParse(nodeEnvironment).success &&
    nodeEnvironment !== parsed.data.APP_ENVIRONMENT
  ) {
    throw new EnvironmentConfigurationError(["APP_ENVIRONMENT"]);
  }

  return parsed.data;
}

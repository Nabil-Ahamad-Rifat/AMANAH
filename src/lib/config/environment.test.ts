import { describe, expect, it } from "vitest";
import {
  EnvironmentConfigurationError,
  parseServerEnvironment,
} from "./environment";

const validEnvironment = {
  APP_ENVIRONMENT: "development",
  APP_ORIGIN: "http://localhost:3000",
  BETTER_AUTH_SECRET: "test-secret-that-is-at-least-32-characters-long",
  MONGODB_DATABASE: "ecommerce_development",
  MONGODB_URI: "mongodb://127.0.0.1:27017/ecommerce_development",
};

describe("parseServerEnvironment", () => {
  it("accepts a valid local configuration and defaults HSTS to disabled", () => {
    expect(parseServerEnvironment(validEnvironment)).toEqual({
      ...validEnvironment,
      HSTS_ENABLED: "false",
    });
  });

  it("rejects an origin containing a path", () => {
    expect(() =>
      parseServerEnvironment({
        ...validEnvironment,
        APP_ORIGIN: "https://shop.example/path",
      }),
    ).toThrow("APP_ORIGIN");
  });

  it("rejects a non-MongoDB database URI without exposing its value", () => {
    const secretValue = "postgres://private-user:private-password@db.example";
    let errorMessage = "";

    try {
      parseServerEnvironment({
        ...validEnvironment,
        MONGODB_URI: secretValue,
      });
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : String(error);
    }

    expect(errorMessage).toContain("MONGODB_URI");
    expect(errorMessage).not.toContain("private-password");
  });

  it("rejects a database name assigned to a different application environment", () => {
    expect(() =>
      parseServerEnvironment({
        ...validEnvironment,
        APP_ENVIRONMENT: "test",
      }),
    ).toThrow("MONGODB_DATABASE");
  });

  it("requires TLS for non-local database hosts", () => {
    expect(() =>
      parseServerEnvironment({
        ...validEnvironment,
        MONGODB_URI: "mongodb://db.example:27017/ecommerce_development",
      }),
    ).toThrow("MONGODB_URI");

    expect(() =>
      parseServerEnvironment({
        ...validEnvironment,
        MONGODB_URI:
          "mongodb://db.example:27017/ecommerce_development?tls=true",
      }),
    ).not.toThrow();

    expect(() =>
      parseServerEnvironment({
        ...validEnvironment,
        MONGODB_URI:
          "mongodb://db.example:27017/ecommerce_development?tls=true&ssl=false",
      }),
    ).toThrow("MONGODB_URI");
  });

  it("requires an HTTPS origin for production", () => {
    expect(() =>
      parseServerEnvironment({
        ...validEnvironment,
        APP_ENVIRONMENT: "production",
        APP_ORIGIN: "http://shop.example",
        MONGODB_DATABASE: "ecommerce_production",
      }),
    ).toThrow("APP_ORIGIN");
  });

  it("requires SMTP settings to be complete and present in production", () => {
    expect(() =>
      parseServerEnvironment({
        ...validEnvironment,
        SMTP_HOST: "smtp.example.com",
      }),
    ).toThrow("SMTP_PORT");

    expect(() =>
      parseServerEnvironment({
        ...validEnvironment,
        APP_ENVIRONMENT: "production",
        APP_ORIGIN: "https://shop.example",
        MONGODB_DATABASE: "ecommerce_production",
        MONGODB_URI: "mongodb+srv://cluster.example/ecommerce_production",
      }),
    ).toThrow("SMTP_HOST");
  });

  it("requires Cloudinary credentials as a complete production configuration", () => {
    expect(() =>
      parseServerEnvironment({
        ...validEnvironment,
        CLOUDINARY_CLOUD_NAME: "amanah",
      }),
    ).toThrow("CLOUDINARY_API_KEY");

    expect(() =>
      parseServerEnvironment({
        ...validEnvironment,
        APP_ENVIRONMENT: "production",
        APP_ORIGIN: "https://shop.example",
        MONGODB_DATABASE: "ecommerce_production",
        MONGODB_URI: "mongodb+srv://cluster.example/ecommerce_production",
        SMTP_HOST: "smtp.example.com",
        SMTP_PORT: "465",
        SMTP_USER: "user",
        SMTP_PASSWORD: "password",
        SMTP_FROM: "noreply@example.com",
      }),
    ).toThrow("CLOUDINARY_CLOUD_NAME");
  });

  it("requires a strong inventory expiry secret in production", () => {
    const productionEnvironment = {
      ...validEnvironment,
      APP_ENVIRONMENT: "production",
      APP_ORIGIN: "https://shop.example",
      BETTER_AUTH_SECRET: "production-secret-that-is-at-least-32-characters",
      MONGODB_DATABASE: "ecommerce_production",
      MONGODB_URI: "mongodb+srv://cluster.example/ecommerce_production",
      SMTP_HOST: "smtp.example.com",
      SMTP_PORT: "465",
      SMTP_USER: "user",
      SMTP_PASSWORD: "password",
      SMTP_FROM: "noreply@example.com",
      CLOUDINARY_CLOUD_NAME: "amanah",
      CLOUDINARY_API_KEY: "key",
      CLOUDINARY_API_SECRET: "secret",
    };
    expect(() => parseServerEnvironment(productionEnvironment)).toThrow(
      "INVENTORY_CRON_SECRET",
    );
    expect(() =>
      parseServerEnvironment({
        ...productionEnvironment,
        INVENTORY_CRON_SECRET: "cron-secret-that-is-at-least-32-characters",
        ORDER_IDEMPOTENCY_SECRET: "order-secret-that-is-at-least-32-characters",
        TURNSTILE_SECRET_KEY: "turnstile-secret-that-is-at-least-32-characters",
      }),
    ).not.toThrow();
    expect(() =>
      parseServerEnvironment({
        ...productionEnvironment,
        INVENTORY_CRON_SECRET: "too-short",
      }),
    ).toThrow("INVENTORY_CRON_SECRET");
  });

  it("rejects an application environment that differs from NODE_ENV", () => {
    expect(() =>
      parseServerEnvironment({
        ...validEnvironment,
        NODE_ENV: "production",
      }),
    ).toThrow("APP_ENVIRONMENT");
  });

  it("reports missing variable names without including other environment values", () => {
    let thrownError: unknown;

    try {
      parseServerEnvironment({
        APP_ENVIRONMENT: "development",
        APP_ORIGIN: "http://localhost:3000",
        BETTER_AUTH_SECRET: "test-secret-that-is-at-least-32-characters-long",
        MONGODB_DATABASE: "ecommerce_development",
        OTHER_SECRET: "must-not-be-logged",
      });
    } catch (error) {
      thrownError = error;
    }

    if (!(thrownError instanceof EnvironmentConfigurationError)) {
      throw new Error("Expected an environment configuration error");
    }

    expect(thrownError.invalidVariables).toEqual(["MONGODB_URI"]);
    expect(thrownError.message).not.toContain("must-not-be-logged");
  });
});

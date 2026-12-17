import "server-only";

import { z } from "zod";
import { ObjectId } from "mongodb";

export const MAX_REQUEST_URL_LENGTH = 2_048;
export const MAX_PAGINATION_LIMIT = 100;
export const MAX_MONEY_MINOR_UNITS = 1_000_000_000_000;

const unsafeObjectKey = /(^\$|\.|^(?:__proto__|prototype|constructor)$)/iu;

export function hasUnsafeObjectKeys(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.some(hasUnsafeObjectKeys);
  }
  if (value && typeof value === "object") {
    return Object.entries(value).some(
      ([key, nested]) =>
        unsafeObjectKey.test(key) || hasUnsafeObjectKeys(nested),
    );
  }
  return false;
}

export const objectSchema = z.unknown().superRefine((value, context) => {
  if (hasUnsafeObjectKeys(value)) {
    context.addIssue({
      code: "custom",
      message: "Object contains an unsafe or unexpected key",
    });
  }
});

export const paginationSchema = z
  .object({
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    limit: z.coerce.number().int().min(1).max(MAX_PAGINATION_LIMIT).default(20),
  })
  .strict();

export const cursorPaginationSchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(MAX_PAGINATION_LIMIT).default(20),
    cursor: z.string().trim().min(1).max(512).optional(),
  })
  .strict();

export const moneyMinorUnitsSchema = z
  .number()
  .int()
  .nonnegative()
  .max(MAX_MONEY_MINOR_UNITS)
  .safe();

export const utcDateSchema = z
  .string()
  .datetime({ offset: true })
  .transform((value) => new Date(value))
  .refine((value) => Number.isFinite(value.getTime()));

export const normalizedTextSchema = (maximumLength: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(maximumLength)
    .transform((value) => value.normalize("NFC"));

export const bangladeshPhoneSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s()-]/g, ""))
  .transform((value) => {
    if (/^01\d{9}$/.test(value)) {
      return `+880${value.slice(1)}`;
    }
    if (/^8801\d{9}$/.test(value)) {
      return `+${value}`;
    }
    if (/^\+8801\d{9}$/.test(value)) {
      return value;
    }
    return value;
  })
  .refine(
    (value) => /^\+8801[3-9]\d{8}$/.test(value),
    "Invalid Bangladesh phone number",
  );

export const objectIdSchema = z
  .string()
  .trim()
  .refine((value) => ObjectId.isValid(value), "Invalid ObjectId")
  .transform((value) => new ObjectId(value).toHexString());

export function parseFiniteInteger(value: unknown): number {
  if (
    typeof value === "number" ||
    (typeof value === "string" && value.trim().length > 0)
  ) {
    const parsed = typeof value === "number" ? value : Number(value);
    if (!Number.isSafeInteger(parsed)) {
      throw new Error("Integer is not a safe finite value");
    }
    return parsed;
  }
  throw new Error("Integer is required");
}

export function parseUrlSearchParams(
  searchParams: URLSearchParams,
  urlLength: number,
): Record<string, string> {
  if (urlLength > MAX_REQUEST_URL_LENGTH) {
    throw new Error("Request URL is too long");
  }

  const result: Record<string, string> = Object.create(null) as Record<
    string,
    string
  >;
  for (const [key, value] of searchParams.entries()) {
    if (unsafeObjectKey.test(key) || searchParams.getAll(key).length !== 1) {
      throw new Error("URL parameter name or multiplicity is invalid");
    }
    result[key] = value;
  }
  return result;
}

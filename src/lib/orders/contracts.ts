import { z } from "zod";
import { normalizedTextSchema } from "@/lib/server/validation";

export const MAX_ORDER_LINES = 20;
export const MAX_ORDER_LINE_QUANTITY = 1_000;

export const bangladeshPhoneSchema = z
  .string()
  .trim()
  .regex(/^01[3-9]\d{8}$/u)
  .transform((value) => `+880${value.slice(1)}`);

export const gmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email()
  .refine((value) => value.endsWith("@gmail.com"), "Email must use gmail.com");

export const idempotencyKeySchema = z
  .string()
  .trim()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/u);

export const checkoutSchema = z
  .object({
    fullName: normalizedTextSchema(100),
    phone: bangladeshPhoneSchema,
    email: gmailSchema,
    districtCode: z.string().trim().min(2).max(40).toUpperCase(),
    address: normalizedTextSchema(500),
    areaCode: z.string().trim().min(2).max(80).toUpperCase(),
    note: normalizedTextSchema(500).optional(),
    codConfirmed: z.literal(true),
    captchaToken: z.string().trim().min(1).max(4096),
  })
  .strict();

export const orderTransitionSchema = z
  .object({
    state: z.enum([
      "confirmed",
      "processing",
      "assigned",
      "in_transit",
      "out_for_delivery",
      "delivered",
      "cancelled",
      "rejected",
      "return_requested",
      "return_approved",
      "returned",
      "refunded",
    ]),
    reason: normalizedTextSchema(240).optional(),
  })
  .strict();

export const orderQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(20),
    cursor: z
      .string()
      .trim()
      .regex(/^[a-f0-9]{24}$/u)
      .optional(),
  })
  .strict();

export const codEventSchema = z
  .object({
    state: z.enum(["collected", "returned"]),
    amount: z.number().int().min(0).max(1_000_000_000_000).safe(),
    reference: normalizedTextSchema(128).optional(),
  })
  .strict();

export type CheckoutInput = z.infer<typeof checkoutSchema>;

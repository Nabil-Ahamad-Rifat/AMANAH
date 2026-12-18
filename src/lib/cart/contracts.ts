import { z } from "zod";
import { objectIdSchema } from "@/lib/server/validation";

export const MAX_CART_LINES = 20;
export const MAX_CART_LINE_QUANTITY = 1_000;
export const CART_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const MAX_MONEY_MINOR_UNITS = 1_000_000_000_000;

export const cartLineMutationSchema = z
  .object({
    variantId: objectIdSchema,
    quantity: z.number().int().min(1).max(MAX_CART_LINE_QUANTITY).safe(),
  })
  .strict();

export const cartQuantitySchema = z
  .object({
    quantity: z.number().int().min(1).max(MAX_CART_LINE_QUANTITY).safe(),
  })
  .strict();

export const couponAttachSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(3)
      .max(64)
      .transform((value) => value.toUpperCase()),
  })
  .strict();

export const deliveryQuoteSchema = z
  .object({
    districtCode: z.string().trim().min(2).max(40).toUpperCase(),
    areaCode: z.string().trim().min(2).max(80).toUpperCase(),
  })
  .strict();

export const couponCreateSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(3)
      .max(64)
      .transform((value) => value.toUpperCase()),
    type: z.enum(["fixed", "percentage"]),
    amount: z.number().int().min(1).max(MAX_MONEY_MINOR_UNITS).safe(),
    maximumDiscount: z
      .number()
      .int()
      .min(0)
      .max(MAX_MONEY_MINOR_UNITS)
      .safe()
      .optional(),
    minimumPurchase: z
      .number()
      .int()
      .min(0)
      .max(MAX_MONEY_MINOR_UNITS)
      .safe()
      .default(0),
    startsAt: z.string().datetime(),
    endsAt: z.string().datetime(),
    productIds: z.array(objectIdSchema).max(100).optional(),
    categoryIds: z.array(objectIdSchema).max(100).optional(),
    variantIds: z.array(objectIdSchema).max(100).optional(),
    globalUsageLimit: z
      .number()
      .int()
      .min(1)
      .max(1_000_000)
      .safe()
      .nullable()
      .optional(),
    perScopeUsageLimit: z
      .number()
      .int()
      .min(1)
      .max(100)
      .safe()
      .nullable()
      .optional(),
    status: z.enum(["active", "paused"]).default("active"),
  })
  .strict()
  .refine((value) => new Date(value.endsAt) > new Date(value.startsAt), {
    path: ["endsAt"],
    message: "Ends at must be after starts at",
  })
  .refine((value) => value.type !== "percentage" || value.amount <= 10_000, {
    path: ["amount"],
    message: "Percentage basis points must not exceed 10000",
  });

export const deliveryZoneCreateSchema = z
  .object({
    districtCode: z.string().trim().min(2).max(40).toUpperCase(),
    areaCode: z.string().trim().min(2).max(80).toUpperCase(),
    codEnabled: z.boolean(),
    baseFee: z.number().int().min(0).max(MAX_MONEY_MINOR_UNITS).safe(),
    weightFeePerKg: z
      .number()
      .int()
      .min(0)
      .max(MAX_MONEY_MINOR_UNITS)
      .safe()
      .default(0),
    freeDeliveryThreshold: z
      .number()
      .int()
      .min(0)
      .max(MAX_MONEY_MINOR_UNITS)
      .safe()
      .nullable()
      .optional(),
  })
  .strict();

export type CartLineMutationInput = z.infer<typeof cartLineMutationSchema>;

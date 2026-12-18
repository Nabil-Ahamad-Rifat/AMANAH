import { z } from "zod";
import { normalizedTextSchema, objectIdSchema } from "@/lib/server/validation";

export const DEFAULT_INVENTORY_LOCATION = {
  code: "MAIN",
  name: "Main Warehouse",
} as const;

export const MAX_INVENTORY_OPERATION_QUANTITY = 1_000_000;
export const MAX_RESERVATION_LINES = 20;
export const MAX_RESERVATION_LINE_QUANTITY = 1_000;
export const RESERVATION_TTL_MS = 15 * 60 * 1_000;
export const MAX_INVENTORY_PAGE_SIZE = 50;
export const MAX_RECONCILIATION_MOVEMENTS = 10_000;

export const inventoryLocationCodeSchema = z
  .string()
  .trim()
  .min(2)
  .max(32)
  .transform((value) => value.toUpperCase())
  .pipe(z.string().regex(/^[A-Z0-9][A-Z0-9_-]*$/u));

export const inventoryLocationCreateSchema = z
  .object({
    code: inventoryLocationCodeSchema,
    name: normalizedTextSchema(100),
  })
  .strict();

export const inventoryLocationStatusSchema = z
  .object({
    status: z.enum(["active", "archived"]),
  })
  .strict();

const operationReasonSchema = normalizedTextSchema(240);
const operationKeySchema = z
  .string()
  .trim()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/u);

const productVariantInput = z
  .object({
    variantId: objectIdSchema,
    locationCode: inventoryLocationCodeSchema,
  })
  .strict();

export const inventoryReceiveSchema = productVariantInput
  .extend({
    quantity: z
      .number()
      .int()
      .min(1)
      .max(MAX_INVENTORY_OPERATION_QUANTITY)
      .safe(),
    reason: operationReasonSchema,
  })
  .strict();

export const inventoryAdjustmentSchema = productVariantInput
  .extend({
    quantityDelta: z
      .number()
      .int()
      .min(-MAX_INVENTORY_OPERATION_QUANTITY)
      .max(MAX_INVENTORY_OPERATION_QUANTITY)
      .safe()
      .refine((value) => value !== 0),
    reason: operationReasonSchema,
  })
  .strict();

export const inventoryQuantityOperationSchema = productVariantInput
  .extend({
    quantity: z
      .number()
      .int()
      .min(1)
      .max(MAX_INVENTORY_OPERATION_QUANTITY)
      .safe(),
    reason: operationReasonSchema,
  })
  .strict();

export const inventoryTransferSchema = z
  .object({
    variantId: objectIdSchema,
    sourceLocationCode: inventoryLocationCodeSchema,
    destinationLocationCode: inventoryLocationCodeSchema,
    quantity: z
      .number()
      .int()
      .min(1)
      .max(MAX_INVENTORY_OPERATION_QUANTITY)
      .safe(),
    reason: operationReasonSchema,
  })
  .strict()
  .refine(
    (transfer) =>
      transfer.sourceLocationCode !== transfer.destinationLocationCode,
    { path: ["destinationLocationCode"], message: "Locations must differ" },
  );

export const stockReservationSchema = z
  .object({
    correlationId: z.string().trim().min(1).max(128),
    lines: z
      .array(
        z
          .object({
            variantId: objectIdSchema,
            locationCode: inventoryLocationCodeSchema,
            quantity: z
              .number()
              .int()
              .min(1)
              .max(MAX_RESERVATION_LINE_QUANTITY)
              .safe(),
          })
          .strict(),
      )
      .min(1)
      .max(MAX_RESERVATION_LINES),
  })
  .strict()
  .superRefine(({ lines }, context) => {
    const keys = new Set<string>();
    lines.forEach((line, index) => {
      const key = `${line.variantId}:${line.locationCode}`;
      if (keys.has(key)) {
        context.addIssue({
          code: "custom",
          path: ["lines", index],
          message: "Duplicate variant and location line",
        });
      }
      keys.add(key);
    });
  });

export const inventoryListQuerySchema = z
  .object({
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(MAX_INVENTORY_PAGE_SIZE)
      .default(20),
    cursor: z
      .string()
      .regex(/^[a-f0-9]{24}$/u)
      .optional(),
    locationCode: inventoryLocationCodeSchema.optional(),
    variantId: objectIdSchema.optional(),
  })
  .strict();

export const inventoryReconciliationQuerySchema = z
  .object({
    variantId: objectIdSchema,
    locationCode: inventoryLocationCodeSchema,
  })
  .strict();

export const inventoryOperationSchema = z.discriminatedUnion("type", [
  inventoryReceiveSchema.extend({ type: z.literal("receive") }).strict(),
  inventoryReceiveSchema
    .extend({ type: z.literal("opening_balance") })
    .strict(),
  inventoryAdjustmentSchema.extend({ type: z.literal("adjustment") }).strict(),
  inventoryQuantityOperationSchema
    .extend({ type: z.literal("quarantine") })
    .strict(),
  inventoryQuantityOperationSchema
    .extend({ type: z.literal("disposal") })
    .strict(),
  inventoryQuantityOperationSchema
    .extend({ type: z.literal("saleable_return") })
    .strict(),
  inventoryQuantityOperationSchema
    .extend({ type: z.literal("damaged_return") })
    .strict(),
  inventoryTransferSchema.extend({ type: z.literal("transfer") }).strict(),
]);

export const inventoryMovementTypeSchema = z.enum([
  "opening_balance",
  "stock_received",
  "manual_adjustment",
  "stock_reserved",
  "reservation_released",
  "sale_committed",
  "sale_cancelled",
  "saleable_return",
  "damaged_return",
  "damage_quarantine",
  "disposal",
  "inter_location_transfer",
]);

export const idempotencyKeySchema = operationKeySchema;

export type InventoryLocationCreateInput = z.infer<
  typeof inventoryLocationCreateSchema
>;
export type InventoryReceiveInput = z.infer<typeof inventoryReceiveSchema>;
export type InventoryAdjustmentInput = z.infer<
  typeof inventoryAdjustmentSchema
>;
export type InventoryQuantityOperationInput = z.infer<
  typeof inventoryQuantityOperationSchema
>;
export type InventoryTransferInput = z.infer<typeof inventoryTransferSchema>;
export type StockReservationInput = z.infer<typeof stockReservationSchema>;
export type InventoryMovementType = z.infer<typeof inventoryMovementTypeSchema>;

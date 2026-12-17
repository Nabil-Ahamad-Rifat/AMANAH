import { z } from "zod";
import {
  MAX_MONEY_MINOR_UNITS,
  normalizedTextSchema,
  objectIdSchema,
} from "@/lib/server/validation";

export const MAX_PRODUCT_IMAGES = 8;
export const MAX_PRODUCT_VARIANTS = 100;
export const MAX_CATALOG_PAGE_SIZE = 50;

export function canonicalizeSlug(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "");
}

export const slugSchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .transform(canonicalizeSlug)
  .pipe(
    z
      .string()
      .min(1)
      .max(80)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u),
  );

export const productStatusSchema = z.enum(["draft", "active", "archived"]);
export const categoryStatusSchema = z.enum(["draft", "active", "archived"]);

const publicText = (maximumLength: number) =>
  normalizedTextSchema(maximumLength);

const seoSchema = z
  .object({
    title: publicText(160).optional(),
    description: publicText(320).optional(),
  })
  .strict();

export const productCreateSchema = z
  .object({
    name: publicText(160),
    slug: slugSchema,
    shortDescription: publicText(320).optional(),
    description: publicText(10_000).optional(),
    brand: publicText(100).optional(),
    categoryId: objectIdSchema,
    status: productStatusSchema.default("draft"),
    basePrice: z.number().int().min(0).max(MAX_MONEY_MINOR_UNITS).safe(),
    salePrice: z
      .number()
      .int()
      .min(0)
      .max(MAX_MONEY_MINOR_UNITS)
      .safe()
      .optional(),
    currency: z.literal("BDT").default("BDT"),
    seo: seoSchema.optional(),
  })
  .strict()
  .refine(
    (product) =>
      product.salePrice === undefined || product.salePrice <= product.basePrice,
    { path: ["salePrice"], message: "Sale price cannot exceed base price" },
  );

export const productUpdateSchema = z
  .object({
    name: publicText(160).optional(),
    slug: slugSchema.optional(),
    shortDescription: publicText(320).optional(),
    description: publicText(10_000).optional(),
    brand: publicText(100).optional(),
    categoryId: objectIdSchema.optional(),
    status: productStatusSchema.optional(),
    basePrice: z
      .number()
      .int()
      .min(0)
      .max(MAX_MONEY_MINOR_UNITS)
      .safe()
      .optional(),
    salePrice: z
      .number()
      .int()
      .min(0)
      .max(MAX_MONEY_MINOR_UNITS)
      .safe()
      .nullable()
      .optional(),
    seo: seoSchema.optional(),
  })
  .strict()
  .refine((product) => Object.keys(product).length > 0, {
    message: "At least one product field is required",
  });

export const categoryCreateSchema = z
  .object({
    name: publicText(100),
    slug: slugSchema,
    parentId: objectIdSchema.optional(),
    status: categoryStatusSchema.default("draft"),
  })
  .strict();

export const categoryUpdateSchema = z
  .object({
    name: publicText(100).optional(),
    slug: slugSchema.optional(),
    status: categoryStatusSchema.optional(),
  })
  .strict()
  .refine((category) => Object.keys(category).length > 0, {
    message: "At least one category field is required",
  });

export const variantCreateSchema = z
  .object({
    sku: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .transform((value) => value.toUpperCase())
      .pipe(z.string().regex(/^[A-Z0-9][A-Z0-9._-]*$/u)),
    attributes: z
      .object({
        size: publicText(40).optional(),
        color: publicText(40).optional(),
        storage: publicText(40).optional(),
        weight: publicText(40).optional(),
        barcode: z.string().trim().min(1).max(80).optional(),
      })
      .strict(),
    priceOverride: z
      .number()
      .int()
      .min(0)
      .max(MAX_MONEY_MINOR_UNITS)
      .safe()
      .optional(),
    status: z.enum(["active", "archived"]).default("active"),
  })
  .strict();

export const variantUpdateSchema = z
  .object({
    sku: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .transform((value) => value.toUpperCase())
      .pipe(z.string().regex(/^[A-Z0-9][A-Z0-9._-]*$/u))
      .optional(),
    attributes: z
      .object({
        size: publicText(40).optional(),
        color: publicText(40).optional(),
        storage: publicText(40).optional(),
        weight: publicText(40).optional(),
        barcode: z.string().trim().min(1).max(80).optional(),
      })
      .strict()
      .optional(),
    priceOverride: z
      .number()
      .int()
      .min(0)
      .max(MAX_MONEY_MINOR_UNITS)
      .safe()
      .nullable()
      .optional(),
    status: z.enum(["active", "archived"]).optional(),
  })
  .strict()
  .refine((variant) => Object.keys(variant).length > 0, {
    message: "At least one variant field is required",
  });

export const catalogQuerySchema = z
  .object({
    q: z.string().trim().min(2).max(100).optional(),
    categoryId: objectIdSchema.optional(),
    sort: z.enum(["newest", "price_asc", "price_desc"]).default("newest"),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(MAX_CATALOG_PAGE_SIZE)
      .default(20),
    cursor: z.string().trim().min(1).max(512).optional(),
  })
  .strict();

export const staffProductListQuerySchema = z
  .object({
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(MAX_CATALOG_PAGE_SIZE)
      .default(20),
    cursor: z
      .string()
      .regex(/^[a-f0-9]{24}$/u)
      .optional(),
  })
  .strict();

export const imageAltSchema = publicText(160).optional().default("");

export type ProductCreateInput = z.infer<typeof productCreateSchema>;
export type ProductUpdateInput = z.infer<typeof productUpdateSchema>;
export type CategoryCreateInput = z.infer<typeof categoryCreateSchema>;
export type CategoryUpdateInput = z.infer<typeof categoryUpdateSchema>;
export type VariantCreateInput = z.infer<typeof variantCreateSchema>;
export type VariantUpdateInput = z.infer<typeof variantUpdateSchema>;

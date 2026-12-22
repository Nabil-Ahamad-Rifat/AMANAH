import { z } from "zod";

const descriptionSchema = z
  .object({
    overview: z.string().trim().min(20).max(4000),
    features: z.array(z.string().trim().min(2).max(240)).max(20),
    specifications: z
      .array(
        z
          .object({
            name: z.string().trim().min(2).max(80),
            value: z.string().trim().min(1).max(240),
          })
          .strict(),
      )
      .max(40),
    packageContents: z.array(z.string().trim().min(1).max(160)).max(20),
    careInstructions: z.string().trim().max(1200).optional(),
  })
  .strict();

const productFields = {
  name: z.string().trim().min(2).max(160),
  sku: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .transform((value) => value.toUpperCase())
    .pipe(z.string().regex(/^[A-Z0-9][A-Z0-9._-]*$/u)),
  shortDescription: z.string().trim().min(10).max(220),
  details: descriptionSchema,
  brand: z.string().trim().max(120).optional(),
  category: z.string().trim().max(120).optional(),
  priceMinor: z.number().int().min(0).max(1_000_000_000).safe(),
  salePriceMinor: z.number().int().min(0).max(1_000_000_000).safe().optional(),
  status: z.enum(["draft", "published", "archived"]),
  seoTitle: z.string().trim().max(70).optional(),
  seoDescription: z.string().trim().max(170).optional(),
};

export const productCreateSchema = z.object(productFields).strict().refine(
  (product) =>
    product.salePriceMinor === undefined ||
    product.salePriceMinor <= product.priceMinor,
  {
    message: "Sale price cannot exceed regular price.",
    path: ["salePriceMinor"],
  },
);

export const productUpdateSchema = z
  .object(productFields)
  .partial()
  .strict()
  .refine((product) => Object.keys(product).length > 0, {
    message: "At least one product field is required.",
  });

export type ProductDescription = z.infer<typeof descriptionSchema>;
export type ProductInput = z.infer<typeof productCreateSchema>;
export type ProductUpdate = z.infer<typeof productUpdateSchema>;

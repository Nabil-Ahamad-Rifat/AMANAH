import "server-only";

import mongoose from "mongoose";
import { connectToMongo } from "@/lib/server/db/mongoose";
import {
  type ProductDescription,
  type ProductInput,
  type ProductUpdate,
} from "@/lib/catalog/product-validation";

export { productCreateSchema, productUpdateSchema } from "@/lib/catalog/product-validation";

const productSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, required: true, maxlength: 160 },
    slug: { type: String, trim: true, maxlength: 200 },
    sku: { type: String, trim: true, uppercase: true, required: true, maxlength: 64 },
    shortDescription: { type: String, trim: true, maxlength: 220 },
    details: {
      overview: { type: String, trim: true, maxlength: 4000 },
      features: { type: [String], default: [] },
      specifications: [
        {
          name: { type: String, trim: true, maxlength: 80 },
          value: { type: String, trim: true, maxlength: 240 },
          _id: false,
        },
      ],
      packageContents: { type: [String], default: [] },
      careInstructions: { type: String, trim: true, maxlength: 1200 },
    },
    brand: { type: String, trim: true, maxlength: 120 },
    category: { type: String, trim: true, maxlength: 120 },
    priceMinor: { type: Number, min: 0, max: 1_000_000_000, required: true },
    salePriceMinor: { type: Number, min: 0, max: 1_000_000_000 },
    currency: { type: String, required: true, default: "BDT", immutable: true },
    status: {
      type: String,
      enum: ["draft", "published", "archived"],
      default: "draft",
      required: true,
    },
    seoTitle: { type: String, trim: true, maxlength: 70 },
    seoDescription: { type: String, trim: true, maxlength: 170 },
    schemaVersion: { type: Number, required: true, default: 1 },
  },
  {
    collection: "products",
    timestamps: true,
    strict: true,
  },
);

productSchema.index({ sku: 1 }, { unique: true });
productSchema.index({ slug: 1 }, { unique: true, sparse: true });
productSchema.index({ status: 1, createdAt: -1 });

const ProductModel =
  mongoose.models.CatalogProduct ??
  mongoose.model("CatalogProduct", productSchema);

export type ProductDto = {
  id: string;
  name: string;
  slug: string;
  sku: string;
  shortDescription: string;
  details: ProductDescription;
  brand?: string;
  category?: string;
  priceMinor: number;
  salePriceMinor?: number;
  currency: "BDT";
  status: "draft" | "published" | "archived";
  seoTitle?: string;
  seoDescription?: string;
  createdAt: string;
  updatedAt: string;
};

function makeSlug(name: string, sku: string): string {
  const slug = name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{Letter}\p{Number}]+/gu, "-")
    .replace(/^-|-$/gu, "")
    .slice(0, 180);
  return slug || sku.toLowerCase();
}

function toDto(product: Record<string, unknown> & { _id: mongoose.Types.ObjectId }): ProductDto {
  const legacyDescription =
    typeof product.description === "string" ? product.description : "";
  const details = (product.details ?? {
    overview: legacyDescription,
    features: [],
    specifications: [],
    packageContents: [],
  }) as ProductDescription;
  const createdAt =
    product.createdAt instanceof Date ? product.createdAt : new Date();
  const updatedAt =
    product.updatedAt instanceof Date ? product.updatedAt : createdAt;
  const sku = String(product.sku ?? "");

  return {
    id: product._id.toString(),
    name: String(product.name ?? ""),
    slug: String(product.slug ?? makeSlug(String(product.name ?? ""), sku)),
    sku,
    shortDescription: String(
      product.shortDescription ?? legacyDescription.slice(0, 220),
    ),
    details,
    ...(typeof product.brand === "string" ? { brand: product.brand } : {}),
    ...(typeof product.category === "string"
      ? { category: product.category }
      : {}),
    priceMinor: Number(product.priceMinor ?? 0),
    ...(typeof product.salePriceMinor === "number"
      ? { salePriceMinor: product.salePriceMinor }
      : {}),
    currency: "BDT",
    status: product.status === "active" ? "published" : (product.status as ProductDto["status"]),
    ...(typeof product.seoTitle === "string"
      ? { seoTitle: product.seoTitle }
      : {}),
    ...(typeof product.seoDescription === "string"
      ? { seoDescription: product.seoDescription }
      : {}),
    createdAt: createdAt.toISOString(),
    updatedAt: updatedAt.toISOString(),
  };
}

export async function listProducts(options: {
  includeUnpublished: boolean;
}): Promise<ProductDto[]> {
  await connectToMongo();
  await ProductModel.init();
  const filter = options.includeUnpublished
    ? { status: { $ne: "archived" } }
    : { status: { $in: ["published", "active"] } };
  const products = await ProductModel.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .limit(200)
    .lean()
    .exec();
  return products.map((product) =>
    toDto(product as Record<string, unknown> & { _id: mongoose.Types.ObjectId }),
  );
}

export async function getProductById(id: string): Promise<ProductDto | null> {
  await connectToMongo();
  await ProductModel.init();
  const product = await ProductModel.findById(id).lean().exec();
  return product
    ? toDto(
        product as Record<string, unknown> & {
          _id: mongoose.Types.ObjectId;
        },
      )
    : null;
}

export async function getProductBySlug(
  slug: string,
): Promise<ProductDto | null> {
  await connectToMongo();
  await ProductModel.init();
  const product = await ProductModel.findOne({ slug, status: "published" })
    .lean()
    .exec();
  return product
    ? toDto(
        product as Record<string, unknown> & {
          _id: mongoose.Types.ObjectId;
        },
      )
    : null;
}

export async function createProduct(input: ProductInput): Promise<ProductDto> {
  await connectToMongo();
  await ProductModel.init();
  const product = await ProductModel.create({
    ...input,
    slug: makeSlug(input.name, input.sku),
  });
  return toDto(product.toObject() as Record<string, unknown> & { _id: mongoose.Types.ObjectId });
}

export async function updateProduct(
  id: string,
  changes: ProductUpdate,
): Promise<ProductDto | null> {
  await connectToMongo();
  await ProductModel.init();
  const current = await ProductModel.findById(id).lean().exec();
  if (!current) return null;
  const currentDto = toDto(
    current as Record<string, unknown> & { _id: mongoose.Types.ObjectId },
  );
  const mergedPrice = changes.priceMinor ?? currentDto.priceMinor;
  const mergedSalePrice = changes.salePriceMinor ?? currentDto.salePriceMinor;
  if (mergedSalePrice !== undefined && mergedSalePrice > mergedPrice) {
    throw new Error("Sale price cannot exceed regular price.");
  }
  const nextSku = changes.sku ?? currentDto.sku;
  const nextName = changes.name ?? currentDto.name;
  const product = await ProductModel.findByIdAndUpdate(
    id,
    {
      $set: {
        ...changes,
        ...(changes.name || changes.sku
          ? { slug: makeSlug(nextName, nextSku) }
          : {}),
      },
    },
    { new: true, runValidators: true },
  )
    .lean()
    .exec();
  return product
    ? toDto(product as Record<string, unknown> & { _id: mongoose.Types.ObjectId })
    : null;
}

export async function archiveProduct(id: string): Promise<ProductDto | null> {
  return updateProduct(id, { status: "archived" });
}

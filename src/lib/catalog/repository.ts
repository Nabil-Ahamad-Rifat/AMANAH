import "server-only";

import {
  MongoServerError,
  ObjectId,
  type Collection,
  type Db,
  type Filter,
  type Sort,
} from "mongodb";
import { getAppDatabase } from "@/lib/server/db/database";
import {
  createCatalogFilterFingerprint,
  decodeCatalogCursor,
  encodeCatalogCursor,
  type CatalogSort,
} from "@/lib/catalog/cursor";
import type {
  CategoryCreateInput,
  CategoryUpdateInput,
  ProductCreateInput,
  ProductUpdateInput,
  VariantCreateInput,
  VariantUpdateInput,
} from "@/lib/catalog/schemas";
import {
  MAX_PRODUCT_IMAGES,
  MAX_PRODUCT_VARIANTS,
} from "@/lib/catalog/schemas";

export type CatalogStatus = "draft" | "active" | "archived";

export type ProductImage = {
  publicId: string;
  url: string;
  width: number;
  height: number;
  bytes: number;
  alt: string;
};

export type ProductDocument = {
  _id: ObjectId;
  name: string;
  slug: string;
  shortDescription?: string;
  description?: string;
  brand?: string;
  categoryId: ObjectId;
  status: CatalogStatus;
  basePrice: number;
  salePrice?: number;
  currentPrice: number;
  currency: "BDT";
  seo?: { title?: string; description?: string };
  images: ProductImage[];
  schemaVersion: 1;
  variantCount: number;
  createdAt: Date;
  updatedAt: Date;
};

export type CategoryDocument = {
  _id: ObjectId;
  name: string;
  slug: string;
  parentId: ObjectId | null;
  status: CatalogStatus;
  activeWriteLeases?: number;
  createdAt: Date;
  updatedAt: Date;
};

export type VariantDocument = {
  _id: ObjectId;
  productId: ObjectId;
  sku: string;
  attributes: VariantCreateInput["attributes"];
  priceOverride?: number;
  status: "active" | "archived";
  createdAt: Date;
  updatedAt: Date;
};

export type PublicProductDto = {
  id: string;
  name: string;
  slug: string;
  shortDescription?: string;
  description?: string;
  brand?: string;
  categoryId: string;
  price: number;
  basePrice?: number;
  currency: "BDT";
  seo?: ProductDocument["seo"];
  images: { url: string; width: number; height: number; alt: string }[];
};

export type StaffProductDto = PublicProductDto & {
  status: CatalogStatus;
  seo?: ProductDocument["seo"];
  createdAt: string;
  updatedAt: string;
};

export type CategoryDto = {
  id: string;
  name: string;
  slug: string;
  parentId: string | null;
  status: CatalogStatus;
};

export type VariantDto = {
  id: string;
  productId: string;
  sku: string;
  attributes: VariantDocument["attributes"];
  priceOverride?: number;
  status: VariantDocument["status"];
};

export class CatalogError extends Error {
  constructor(
    readonly code:
      | "not_found"
      | "category_unavailable"
      | "category_has_products"
      | "category_has_children"
      | "duplicate_slug"
      | "duplicate_sku"
      | "product_conflict"
      | "sale_price_invalid"
      | "image_limit"
      | "variant_limit"
      | "variant_conflict",
    message: string = code,
  ) {
    super(message);
    this.name = "CatalogError";
  }
}

let indexesPromise: Promise<void> | undefined;

export async function ensureCatalogIndexes(db?: Db): Promise<void> {
  if (!indexesPromise) {
    indexesPromise = (async () => {
      const database = db ?? (await getAppDatabase());
      await Promise.all([
        database.collection<ProductDocument>("products").createIndexes([
          {
            key: { slug: 1 },
            name: "products_slug_unique",
            unique: true,
          },
          {
            key: { status: 1, categoryId: 1, createdAt: -1, _id: -1 },
            name: "products_public_category_newest",
          },
          {
            key: { status: 1, currentPrice: 1, _id: 1 },
            name: "products_public_price_asc",
          },
          {
            key: { status: 1, currentPrice: -1, _id: -1 },
            name: "products_public_price_desc",
          },
          {
            key: { name: "text", brand: "text", description: "text" },
            name: "products_catalog_text",
          },
        ]),
        database.collection<CategoryDocument>("categories").createIndexes([
          {
            key: { slug: 1 },
            name: "categories_slug_unique",
            unique: true,
          },
          {
            key: { parentId: 1, status: 1, name: 1 },
            name: "categories_parent_status_name",
          },
        ]),
        database.collection<VariantDocument>("productVariants").createIndexes([
          {
            key: { sku: 1 },
            name: "product_variants_sku_unique",
            unique: true,
          },
          {
            key: { productId: 1, status: 1, _id: 1 },
            name: "product_variants_product_status",
          },
        ]),
      ]);
    })().catch((error: unknown) => {
      indexesPromise = undefined;
      throw error;
    });
  }
  await indexesPromise;
}

function isDuplicateKey(error: unknown): boolean {
  return error instanceof MongoServerError && error.code === 11000;
}

function toPublicDto(product: ProductDocument): PublicProductDto {
  return {
    id: product._id.toHexString(),
    name: product.name,
    slug: product.slug,
    ...(product.shortDescription
      ? { shortDescription: product.shortDescription }
      : {}),
    ...(product.description ? { description: product.description } : {}),
    ...(product.brand ? { brand: product.brand } : {}),
    categoryId: product.categoryId.toHexString(),
    price: product.currentPrice,
    ...(product.salePrice !== undefined
      ? { basePrice: product.basePrice }
      : {}),
    currency: product.currency,
    ...(product.seo ? { seo: product.seo } : {}),
    images: product.images.map(({ url, width, height, alt }) => ({
      url,
      width,
      height,
      alt,
    })),
  };
}

function toStaffDto(product: ProductDocument): StaffProductDto {
  return {
    ...toPublicDto(product),
    status: product.status,
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
  };
}

function toCategoryDto(category: CategoryDocument): CategoryDto {
  return {
    id: category._id.toHexString(),
    name: category.name,
    slug: category.slug,
    parentId: category.parentId?.toHexString() ?? null,
    status: category.status,
  };
}

function toVariantDto(variant: VariantDocument): VariantDto {
  return {
    id: variant._id.toHexString(),
    productId: variant.productId.toHexString(),
    sku: variant.sku,
    attributes: variant.attributes,
    ...(variant.priceOverride !== undefined
      ? { priceOverride: variant.priceOverride }
      : {}),
    status: variant.status,
  };
}

function getPublicSort(sort: CatalogSort): Sort {
  if (sort === "price_asc") {
    return { currentPrice: 1, _id: 1 };
  }
  if (sort === "price_desc") {
    return { currentPrice: -1, _id: -1 };
  }
  return { createdAt: -1, _id: -1 };
}

function buildCursorFilter(
  cursor: ReturnType<typeof decodeCatalogCursor>,
): Filter<ProductDocument> {
  if (cursor.sort === "newest") {
    if (typeof cursor.value !== "string") {
      throw new Error("Invalid catalog cursor value");
    }
    const createdAt = new Date(cursor.value);
    return {
      $or: [
        { createdAt: { $lt: createdAt } },
        { createdAt, _id: { $lt: new ObjectId(cursor.id) } },
      ],
    };
  }
  if (typeof cursor.value !== "number") {
    throw new Error("Invalid catalog cursor value");
  }
  const operator = cursor.sort === "price_asc" ? "$gt" : "$lt";
  const tieOperator = cursor.sort === "price_asc" ? "$gt" : "$lt";
  return {
    $or: [
      { currentPrice: { [operator]: cursor.value } },
      {
        currentPrice: cursor.value,
        _id: { [tieOperator]: new ObjectId(cursor.id) },
      },
    ],
  } as Filter<ProductDocument>;
}

function combineFilters(
  ...filters: Filter<ProductDocument>[]
): Filter<ProductDocument> {
  const present = filters.filter((filter) => Object.keys(filter).length > 0);
  if (present.length === 0) return {};
  if (present.length === 1) return present[0];
  return { $and: present };
}

export async function listPublicProducts(input: {
  query?: string;
  categoryId?: string;
  sort: CatalogSort;
  limit: number;
  cursor?: string;
  cursorSecret: string;
}): Promise<{
  items: PublicProductDto[];
  nextCursor: string | null;
}> {
  const db = await getAppDatabase();
  await ensureCatalogIndexes(db);

  const fingerprint = createCatalogFilterFingerprint(input);
  const cursor = input.cursor
    ? decodeCatalogCursor(
        input.cursor,
        input.cursorSecret,
        fingerprint,
        input.sort,
      )
    : undefined;
  const clauses: Filter<ProductDocument>[] = [{ status: "active" }];
  if (input.categoryId) {
    clauses.push({ categoryId: new ObjectId(input.categoryId) });
  }
  if (input.query) {
    clauses.push({ $text: { $search: input.query } });
  }
  if (cursor) {
    clauses.push(buildCursorFilter(cursor));
  }

  const rows = await db
    .collection<ProductDocument>("products")
    .find(combineFilters(...clauses), {
      projection: {
        _id: 1,
        createdAt: 1,
        name: 1,
        slug: 1,
        shortDescription: 1,
        description: 1,
        brand: 1,
        categoryId: 1,
        basePrice: 1,
        salePrice: 1,
        currentPrice: 1,
        currency: 1,
        seo: 1,
        images: 1,
      },
      maxTimeMS: 3_000,
    })
    .sort(getPublicSort(input.sort))
    .limit(input.limit + 1)
    .toArray();
  const hasMore = rows.length > input.limit;
  const visible = hasMore ? rows.slice(0, input.limit) : rows;
  const last = visible.at(-1);
  let nextCursor: string | null = null;
  if (hasMore && last) {
    nextCursor = encodeCatalogCursor(
      {
        sort: input.sort,
        value:
          input.sort === "newest"
            ? last.createdAt.toISOString()
            : last.currentPrice,
        id: last._id.toHexString(),
        filter: fingerprint,
      },
      input.cursorSecret,
    );
  }
  return {
    items: visible.map(toPublicDto),
    nextCursor,
  };
}

export async function getPublicProductBySlug(
  slug: string,
): Promise<PublicProductDto | null> {
  const db = await getAppDatabase();
  await ensureCatalogIndexes(db);
  const product = await db.collection<ProductDocument>("products").findOne(
    { slug, status: "active" },
    {
      projection: {
        _id: 1,
        name: 1,
        slug: 1,
        shortDescription: 1,
        description: 1,
        brand: 1,
        categoryId: 1,
        basePrice: 1,
        salePrice: 1,
        currentPrice: 1,
        currency: 1,
        seo: 1,
        images: 1,
      },
      maxTimeMS: 3_000,
    },
  );
  return product ? toPublicDto(product) : null;
}

export async function listStaffProducts(input: {
  limit: number;
  cursor?: string;
}): Promise<{ items: StaffProductDto[]; nextCursor: string | null }> {
  const db = await getAppDatabase();
  await ensureCatalogIndexes(db);
  let afterId: ObjectId | undefined;
  if (input.cursor) {
    if (!/^[a-f0-9]{24}$/u.test(input.cursor)) {
      throw new Error("Invalid product cursor");
    }
    afterId = new ObjectId(input.cursor);
  }
  const filter: Filter<ProductDocument> = afterId
    ? { _id: { $gt: afterId } }
    : {};
  const products = await db
    .collection<ProductDocument>("products")
    .find(filter, { maxTimeMS: 3_000 })
    .sort({ _id: 1 })
    .limit(input.limit + 1)
    .toArray();
  const hasMore = products.length > input.limit;
  const visible = hasMore ? products.slice(0, input.limit) : products;
  return {
    items: visible.map(toStaffDto),
    nextCursor:
      hasMore && visible.length > 0
        ? visible[visible.length - 1]._id.toHexString()
        : null,
  };
}

export async function getStaffProduct(
  id: string,
): Promise<StaffProductDto | null> {
  const db = await getAppDatabase();
  await ensureCatalogIndexes(db);
  const product = await db
    .collection<ProductDocument>("products")
    .findOne({ _id: new ObjectId(id) }, { maxTimeMS: 3_000 });
  return product ? toStaffDto(product) : null;
}

async function requireCategory(
  categories: Collection<CategoryDocument>,
  categoryId: string,
  productStatus: CatalogStatus,
): Promise<void> {
  const category = await categories.findOne(
    { _id: new ObjectId(categoryId) },
    { projection: { status: 1 } },
  );
  if (
    !category ||
    category.status === "archived" ||
    (productStatus === "active" && category.status !== "active")
  ) {
    throw new CatalogError("category_unavailable");
  }
}

async function acquireCategoryLease(
  categories: Collection<CategoryDocument>,
  categoryId: ObjectId,
): Promise<() => Promise<void>> {
  const acquired = await categories.updateOne(
    {
      _id: categoryId,
      status: "active",
      $or: [
        { activeWriteLeases: { $exists: false } },
        { activeWriteLeases: { $lt: 100_000 } },
      ],
    },
    {
      $inc: { activeWriteLeases: 1 },
      $set: { updatedAt: new Date() },
    },
  );
  if (acquired.matchedCount !== 1) {
    throw new CatalogError("category_unavailable");
  }
  return async () => {
    const released = await categories.updateOne(
      { _id: categoryId, activeWriteLeases: { $gt: 0 } },
      {
        $inc: { activeWriteLeases: -1 },
        $set: { updatedAt: new Date() },
      },
    );
    if (released.matchedCount !== 1) {
      throw new Error("Category write lease could not be released");
    }
  };
}

export async function createProduct(
  input: ProductCreateInput,
): Promise<StaffProductDto> {
  const db = await getAppDatabase();
  await ensureCatalogIndexes(db);
  await requireCategory(
    db.collection<CategoryDocument>("categories"),
    input.categoryId,
    input.status,
  );
  const now = new Date();
  const document: ProductDocument = {
    _id: new ObjectId(),
    name: input.name,
    slug: input.slug,
    ...(input.shortDescription
      ? { shortDescription: input.shortDescription }
      : {}),
    ...(input.description ? { description: input.description } : {}),
    ...(input.brand ? { brand: input.brand } : {}),
    categoryId: new ObjectId(input.categoryId),
    status: input.status,
    basePrice: input.basePrice,
    ...(input.salePrice !== undefined ? { salePrice: input.salePrice } : {}),
    currentPrice: input.salePrice ?? input.basePrice,
    currency: "BDT",
    ...(input.seo ? { seo: input.seo } : {}),
    images: [],
    schemaVersion: 1,
    variantCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  const releaseLease =
    input.status === "active"
      ? await acquireCategoryLease(
          db.collection<CategoryDocument>("categories"),
          document.categoryId,
        )
      : undefined;
  try {
    await db.collection<ProductDocument>("products").insertOne(document);
  } catch (error) {
    if (isDuplicateKey(error)) {
      throw new CatalogError("duplicate_slug");
    }
    throw error;
  } finally {
    await releaseLease?.();
  }
  return toStaffDto(document);
}

export async function updateProduct(
  id: string,
  input: ProductUpdateInput,
): Promise<StaffProductDto> {
  const db = await getAppDatabase();
  await ensureCatalogIndexes(db);
  const products = db.collection<ProductDocument>("products");
  const current = await products.findOne({ _id: new ObjectId(id) });
  if (!current) throw new CatalogError("not_found");

  const categoryId = input.categoryId ?? current.categoryId.toHexString();
  const status = input.status ?? current.status;
  const categories = db.collection<CategoryDocument>("categories");
  if (status !== "archived") {
    await requireCategory(categories, categoryId, status);
  }

  const basePrice = input.basePrice ?? current.basePrice;
  const salePrice =
    input.salePrice === null
      ? undefined
      : (input.salePrice ?? current.salePrice);
  if (salePrice !== undefined && salePrice > basePrice) {
    throw new CatalogError(
      "sale_price_invalid",
      "Sale price cannot exceed base price",
    );
  }
  const now = new Date();
  const set: Partial<ProductDocument> = {
    updatedAt: now,
    currentPrice: salePrice ?? basePrice,
  };
  if (input.name !== undefined) set.name = input.name;
  if (input.slug !== undefined) set.slug = input.slug;
  if (input.shortDescription !== undefined) {
    set.shortDescription = input.shortDescription;
  }
  if (input.description !== undefined) set.description = input.description;
  if (input.brand !== undefined) set.brand = input.brand;
  if (input.categoryId !== undefined) {
    set.categoryId = new ObjectId(input.categoryId);
  }
  if (input.status !== undefined) set.status = input.status;
  if (input.basePrice !== undefined) set.basePrice = input.basePrice;
  if (input.salePrice !== undefined && input.salePrice !== null) {
    set.salePrice = input.salePrice;
  }
  if (input.seo !== undefined) set.seo = input.seo;
  const updateDocument: {
    $set: Partial<ProductDocument>;
    $unset?: { salePrice: "" };
  } = { $set: set };
  if (input.salePrice === null) updateDocument.$unset = { salePrice: "" };

  const releaseLease =
    status === "active"
      ? await acquireCategoryLease(categories, new ObjectId(categoryId))
      : undefined;
  try {
    const update = await products.updateOne(
      { _id: current._id, updatedAt: current.updatedAt },
      updateDocument,
    );
    if (update.matchedCount === 0) {
      throw new CatalogError("product_conflict");
    }
    const updated = await products.findOne({ _id: current._id });
    if (!updated) throw new CatalogError("not_found");
    return toStaffDto(updated);
  } catch (error) {
    if (error instanceof CatalogError) throw error;
    if (isDuplicateKey(error)) throw new CatalogError("duplicate_slug");
    throw error;
  } finally {
    await releaseLease?.();
  }
}

export async function archiveProduct(id: string): Promise<void> {
  const db = await getAppDatabase();
  await ensureCatalogIndexes(db);
  const result = await db
    .collection<ProductDocument>("products")
    .updateOne(
      { _id: new ObjectId(id), status: { $ne: "archived" } },
      { $set: { status: "archived", updatedAt: new Date() } },
    );
  if (result.matchedCount === 0) {
    const exists = await db
      .collection<ProductDocument>("products")
      .findOne({ _id: new ObjectId(id) }, { projection: { _id: 1 } });
    if (!exists) throw new CatalogError("not_found");
  }
}

export async function appendProductImage(
  id: string,
  image: ProductImage,
): Promise<void> {
  const db = await getAppDatabase();
  await ensureCatalogIndexes(db);
  const result = await db.collection<ProductDocument>("products").updateOne(
    {
      _id: new ObjectId(id),
      status: { $ne: "archived" },
      $expr: { $lt: [{ $size: "$images" }, MAX_PRODUCT_IMAGES] },
    },
    {
      $push: { images: image },
      $set: { updatedAt: new Date() },
    },
  );
  if (result.matchedCount === 0) {
    const exists = await db
      .collection<ProductDocument>("products")
      .findOne(
        { _id: new ObjectId(id) },
        { projection: { images: 1, status: 1 } },
      );
    if (!exists) throw new CatalogError("not_found");
    if (exists.status === "archived") {
      throw new CatalogError("product_conflict");
    }
    throw new CatalogError("image_limit");
  }
}

export async function removeProductImage(
  id: string,
  imageUrl: string,
): Promise<ProductImage | null> {
  const db = await getAppDatabase();
  await ensureCatalogIndexes(db);
  const products = db.collection<ProductDocument>("products");
  const product = await products.findOne({ _id: new ObjectId(id) });
  if (!product) throw new CatalogError("not_found");
  const image = product.images.find((item) => item.url === imageUrl);
  if (!image) return null;
  const result = await products.updateOne(
    { _id: product._id, "images.url": imageUrl },
    {
      $pull: { images: { url: imageUrl } },
      $set: { updatedAt: new Date() },
    },
  );
  return result.modifiedCount === 1 ? image : null;
}

export async function listPublicCategories(): Promise<CategoryDto[]> {
  const db = await getAppDatabase();
  await ensureCatalogIndexes(db);
  const categories = await db
    .collection<CategoryDocument>("categories")
    .find(
      { status: "active" },
      { projection: { _id: 1, name: 1, slug: 1, parentId: 1, status: 1 } },
    )
    .sort({ parentId: 1, name: 1 })
    .limit(500)
    .toArray();
  return categories.map(toCategoryDto);
}

export async function getPublicCategoryBySlug(
  slug: string,
): Promise<CategoryDto | null> {
  const db = await getAppDatabase();
  await ensureCatalogIndexes(db);
  const category = await db
    .collection<CategoryDocument>("categories")
    .findOne(
      { slug, status: "active" },
      { projection: { _id: 1, name: 1, slug: 1, parentId: 1, status: 1 } },
    );
  return category ? toCategoryDto(category) : null;
}

export async function listStaffCategories(): Promise<CategoryDto[]> {
  const db = await getAppDatabase();
  await ensureCatalogIndexes(db);
  const categories = await db
    .collection<CategoryDocument>("categories")
    .find(
      {},
      { projection: { _id: 1, name: 1, slug: 1, parentId: 1, status: 1 } },
    )
    .sort({ name: 1, _id: 1 })
    .limit(500)
    .toArray();
  return categories.map(toCategoryDto);
}

export async function createCategory(
  input: CategoryCreateInput,
): Promise<CategoryDto> {
  const db = await getAppDatabase();
  await ensureCatalogIndexes(db);
  if (input.parentId) {
    const parent = await db
      .collection<CategoryDocument>("categories")
      .findOne(
        { _id: new ObjectId(input.parentId), status: "active" },
        { projection: { _id: 1 } },
      );
    if (!parent) throw new CatalogError("category_unavailable");
  }
  const now = new Date();
  const document: CategoryDocument = {
    _id: new ObjectId(),
    name: input.name,
    slug: input.slug,
    parentId: input.parentId ? new ObjectId(input.parentId) : null,
    status: input.status,
    createdAt: now,
    updatedAt: now,
  };
  const releaseLease = input.parentId
    ? await acquireCategoryLease(
        db.collection<CategoryDocument>("categories"),
        new ObjectId(input.parentId),
      )
    : undefined;
  try {
    await db.collection<CategoryDocument>("categories").insertOne(document);
  } catch (error) {
    if (isDuplicateKey(error)) throw new CatalogError("duplicate_slug");
    throw error;
  } finally {
    await releaseLease?.();
  }
  return toCategoryDto(document);
}

export async function updateCategory(
  id: string,
  input: CategoryUpdateInput,
): Promise<CategoryDto> {
  const db = await getAppDatabase();
  await ensureCatalogIndexes(db);
  const categories = db.collection<CategoryDocument>("categories");
  const current = await categories.findOne({ _id: new ObjectId(id) });
  if (!current) throw new CatalogError("not_found");
  if (input.status === "active" && current.parentId) {
    const parent = await categories.findOne(
      { _id: current.parentId, status: "active" },
      { projection: { _id: 1 } },
    );
    if (!parent) throw new CatalogError("category_unavailable");
  }
  if (input.status === "archived") {
    const [activeProducts, activeChildren] = await Promise.all([
      db
        .collection<ProductDocument>("products")
        .countDocuments(
          { categoryId: current._id, status: "active" },
          { limit: 1 },
        ),
      categories.countDocuments(
        { parentId: current._id, status: "active" },
        { limit: 1 },
      ),
    ]);
    if (activeProducts > 0) throw new CatalogError("category_has_products");
    if (activeChildren > 0) throw new CatalogError("category_has_children");
  }
  const set: Partial<CategoryDocument> = { updatedAt: new Date() };
  if (input.name !== undefined) set.name = input.name;
  if (input.slug !== undefined) set.slug = input.slug;
  if (input.status !== undefined) set.status = input.status;
  const releaseParentLease =
    input.status === "active" && current.parentId
      ? await acquireCategoryLease(categories, current.parentId)
      : undefined;
  try {
    const update = await categories.updateOne(
      {
        _id: current._id,
        updatedAt: current.updatedAt,
        ...(input.status === "archived"
          ? {
              $or: [
                { activeWriteLeases: 0 },
                { activeWriteLeases: { $exists: false } },
              ],
            }
          : {}),
      },
      { $set: set },
    );
    if (update.matchedCount === 0) throw new CatalogError("product_conflict");
    const updated = await categories.findOne({ _id: current._id });
    if (!updated) throw new CatalogError("not_found");
    return toCategoryDto(updated);
  } catch (error) {
    if (error instanceof CatalogError) throw error;
    if (isDuplicateKey(error)) throw new CatalogError("duplicate_slug");
    throw error;
  } finally {
    await releaseParentLease?.();
  }
}

export async function createProductVariant(
  productId: string,
  input: VariantCreateInput,
): Promise<VariantDto> {
  const db = await getAppDatabase();
  await ensureCatalogIndexes(db);
  const products = db.collection<ProductDocument>("products");
  const product = await products.findOne(
    { _id: new ObjectId(productId), status: { $ne: "archived" } },
    { projection: { _id: 1 } },
  );
  if (!product) throw new CatalogError("not_found");
  const reserved = await products.updateOne(
    {
      _id: product._id,
      $expr: {
        $lt: [{ $ifNull: ["$variantCount", 0] }, MAX_PRODUCT_VARIANTS],
      },
    },
    { $inc: { variantCount: 1 } },
  );
  if (reserved.matchedCount !== 1) {
    throw new CatalogError("variant_limit");
  }
  const variants = db.collection<VariantDocument>("productVariants");
  const now = new Date();
  const document: VariantDocument = {
    _id: new ObjectId(),
    productId: product._id,
    sku: input.sku,
    attributes: input.attributes,
    ...(input.priceOverride !== undefined
      ? { priceOverride: input.priceOverride }
      : {}),
    status: input.status,
    createdAt: now,
    updatedAt: now,
  };
  let inserted = false;
  try {
    await variants.insertOne(document);
    inserted = true;
  } catch (error) {
    if (isDuplicateKey(error)) throw new CatalogError("duplicate_sku");
    throw error;
  } finally {
    if (!inserted) {
      await products.updateOne(
        { _id: product._id, variantCount: { $gt: 0 } },
        { $inc: { variantCount: -1 } },
      );
    }
  }
  return toVariantDto(document);
}

export async function updateProductVariant(
  productId: string,
  variantId: string,
  input: VariantUpdateInput,
): Promise<VariantDto> {
  const db = await getAppDatabase();
  await ensureCatalogIndexes(db);
  const productObjectId = new ObjectId(productId);
  const variantObjectId = new ObjectId(variantId);
  const product = await db
    .collection<ProductDocument>("products")
    .findOne(
      { _id: productObjectId, status: { $ne: "archived" } },
      { projection: { _id: 1 } },
    );
  if (!product) throw new CatalogError("not_found");
  const variants = db.collection<VariantDocument>("productVariants");
  const current = await variants.findOne({
    _id: variantObjectId,
    productId: productObjectId,
  });
  if (!current) throw new CatalogError("not_found");

  const set: Partial<VariantDocument> = { updatedAt: new Date() };
  if (input.sku !== undefined) set.sku = input.sku;
  if (input.attributes !== undefined) set.attributes = input.attributes;
  if (input.status !== undefined) set.status = input.status;
  if (input.priceOverride !== undefined && input.priceOverride !== null) {
    set.priceOverride = input.priceOverride;
  }
  const updateDocument: {
    $set: Partial<VariantDocument>;
    $unset?: { priceOverride: "" };
  } = { $set: set };
  if (input.priceOverride === null) {
    updateDocument.$unset = { priceOverride: "" };
  }
  try {
    const update = await variants.updateOne(
      {
        _id: current._id,
        productId: productObjectId,
        updatedAt: current.updatedAt,
      },
      updateDocument,
    );
    if (update.matchedCount === 0) {
      throw new CatalogError("variant_conflict");
    }
    const updated = await variants.findOne({
      _id: current._id,
      productId: productObjectId,
    });
    if (!updated) throw new CatalogError("not_found");
    return toVariantDto(updated);
  } catch (error) {
    if (error instanceof CatalogError) throw error;
    if (isDuplicateKey(error)) throw new CatalogError("duplicate_sku");
    throw error;
  }
}

export async function getActiveProductIdBySlug(
  slug: string,
): Promise<string | null> {
  const db = await getAppDatabase();
  await ensureCatalogIndexes(db);
  const product = await db
    .collection<ProductDocument>("products")
    .findOne(
      { slug, status: "active" },
      { projection: { _id: 1 }, maxTimeMS: 3_000 },
    );
  return product?._id.toHexString() ?? null;
}

export async function listProductVariants(
  productId: string,
  includeArchived = false,
): Promise<VariantDto[]> {
  const db = await getAppDatabase();
  await ensureCatalogIndexes(db);
  const product = await db
    .collection<ProductDocument>("products")
    .findOne({ _id: new ObjectId(productId) }, { projection: { _id: 1 } });
  if (!product) throw new CatalogError("not_found");
  const variants = await db
    .collection<VariantDocument>("productVariants")
    .find(
      {
        productId: product._id,
        ...(includeArchived ? {} : { status: "active" }),
      },
      {
        projection: {
          _id: 1,
          productId: 1,
          sku: 1,
          attributes: 1,
          priceOverride: 1,
          status: 1,
        },
      },
    )
    .sort({ _id: 1 })
    .limit(MAX_PRODUCT_VARIANTS)
    .toArray();
  return variants.map(toVariantDto);
}

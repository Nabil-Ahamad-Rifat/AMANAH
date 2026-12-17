import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const state = vi.hoisted(() => ({
  database: undefined as
    | {
        collection: (name: string) => unknown;
      }
    | undefined,
}));

vi.mock("@/lib/server/db/database", () => ({
  getAppDatabase: vi.fn(async () => state.database),
}));

import { ObjectId } from "mongodb";
import { createProduct, listPublicProducts } from "./repository";
import { productCreateSchema } from "./schemas";

describe("catalog repository boundaries", () => {
  const productId = new ObjectId("507f1f77bcf86cd799439011");
  const categoryId = new ObjectId("507f1f77bcf86cd799439012");
  const createdAt = new Date("2026-01-01T00:00:00.000Z");
  const productRows = [
    {
      _id: productId,
      name: "Camera",
      slug: "camera",
      categoryId,
      status: "active",
      basePrice: 20_000,
      salePrice: 18_000,
      currentPrice: 18_000,
      currency: "BDT",
      images: [],
      createdAt,
      updatedAt: createdAt,
      supplierCost: 2_000,
      internalNotes: "not public",
    },
    {
      _id: new ObjectId("507f1f77bcf86cd799439013"),
      name: "Camera 2",
      slug: "camera-2",
      categoryId,
      status: "active",
      basePrice: 30_000,
      currentPrice: 30_000,
      currency: "BDT",
      images: [],
      createdAt: new Date("2025-12-31T00:00:00.000Z"),
      updatedAt: createdAt,
    },
  ];

  let productFilter: unknown;
  let productProjection: unknown;
  let insertDocument: unknown;
  let productIndexes: unknown[];
  let findCursor: {
    sort: ReturnType<typeof vi.fn>;
    limit: ReturnType<typeof vi.fn>;
    toArray: ReturnType<typeof vi.fn>;
  };
  let collections: Record<
    string,
    {
      createIndexes: ReturnType<typeof vi.fn>;
      find: ReturnType<typeof vi.fn>;
      findOne: ReturnType<typeof vi.fn>;
      insertOne: ReturnType<typeof vi.fn>;
      updateOne: ReturnType<typeof vi.fn>;
      countDocuments: ReturnType<typeof vi.fn>;
    }
  >;

  beforeEach(() => {
    productFilter = undefined;
    productProjection = undefined;
    insertDocument = undefined;
    productIndexes = [];
    findCursor = {
      sort: vi.fn(function (this: typeof findCursor) {
        return this;
      }),
      limit: vi.fn(function (this: typeof findCursor) {
        return this;
      }),
      toArray: vi.fn(async () => productRows),
    };
    collections = {
      products: {
        createIndexes: vi.fn(async (indexes: unknown[]) => {
          productIndexes = indexes;
          return [];
        }),
        find: vi.fn((filter: unknown, options: { projection?: unknown }) => {
          productFilter = filter;
          productProjection = options.projection;
          return findCursor;
        }),
        findOne: vi.fn(async () => null),
        insertOne: vi.fn(async (document: unknown) => {
          insertDocument = document;
        }),
        updateOne: vi.fn(async () => ({ matchedCount: 1, modifiedCount: 1 })),
        countDocuments: vi.fn(async () => 0),
      },
      categories: {
        createIndexes: vi.fn(async () => []),
        find: vi.fn(),
        findOne: vi.fn(async () => ({ status: "active" })),
        insertOne: vi.fn(async () => undefined),
        updateOne: vi.fn(async () => ({ matchedCount: 1 })),
        countDocuments: vi.fn(async () => 0),
      },
      productVariants: {
        createIndexes: vi.fn(async () => []),
        find: vi.fn(),
        findOne: vi.fn(),
        insertOne: vi.fn(),
        updateOne: vi.fn(),
        countDocuments: vi.fn(),
      },
    };
    state.database = {
      collection: (name) => {
        const collection = collections[name];
        if (!collection) throw new Error(`Unexpected collection: ${name}`);
        return collection;
      },
    };
  });

  it("uses allowlisted public filters and maps only public DTO fields", async () => {
    const result = await listPublicProducts({
      query: "camera",
      sort: "newest",
      limit: 1,
      cursorSecret: "a-test-secret-long-enough-for-cursor-signing",
    });

    expect(productFilter).toEqual({
      $and: [{ status: "active" }, { $text: { $search: "camera" } }],
    });
    expect(productProjection).toMatchObject({
      _id: 1,
      name: 1,
      currentPrice: 1,
    });
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      id: productId.toHexString(),
      price: 18_000,
      basePrice: 20_000,
    });
    expect(result.items[0]).not.toHaveProperty("supplierCost");
    expect(result.items[0]).not.toHaveProperty("internalNotes");
    expect(result.nextCursor).toBeTruthy();
    expect(productIndexes).toContainEqual(
      expect.objectContaining({
        key: { slug: 1 },
        unique: true,
      }),
    );
    expect(productIndexes).toContainEqual(
      expect.objectContaining({
        key: { name: "text", brand: "text", description: "text" },
      }),
    );
  });

  it("creates only repository-owned fields and initializes bounded collections", async () => {
    const input = productCreateSchema.parse({
      name: "Camera",
      slug: "camera",
      categoryId: categoryId.toHexString(),
      basePrice: 20_000,
      salePrice: 18_000,
    });
    await createProduct(input);
    const document = insertDocument as Record<string, unknown>;
    expect(document).toMatchObject({
      name: "Camera",
      slug: "camera",
      status: "draft",
      basePrice: 20_000,
      salePrice: 18_000,
      currentPrice: 18_000,
      currency: "BDT",
      images: [],
      variantCount: 0,
      schemaVersion: 1,
    });
    expect(document).not.toHaveProperty("supplierCost");
    expect(document).not.toHaveProperty("stock");
  });
});

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import {
  categoryCreateSchema,
  categoryUpdateSchema,
  catalogQuerySchema,
  canonicalizeSlug,
  productCreateSchema,
  productUpdateSchema,
  variantCreateSchema,
  variantUpdateSchema,
} from "./schemas";

describe("catalog input schemas", () => {
  it("canonicalizes slugs and rejects empty canonical values", () => {
    expect(canonicalizeSlug("  Càmera & Audio  ")).toBe("camera-audio");
    expect(() =>
      productCreateSchema.parse({
        name: "Camera",
        slug: "!!!",
        categoryId: "507f1f77bcf86cd799439011",
        basePrice: 100,
      }),
    ).toThrow();
  });

  it("rejects forbidden product properties and invalid sale prices", () => {
    const base = {
      name: "Camera",
      slug: "camera",
      categoryId: "507f1f77bcf86cd799439011",
      basePrice: 100,
    };
    expect(() => productCreateSchema.parse({ ...base, stock: 5 })).toThrow();
    expect(() =>
      productCreateSchema.parse({ ...base, salePrice: 101 }),
    ).toThrow();
    expect(productCreateSchema.parse(base).status).toBe("draft");
  });

  it("allows explicit field updates but not empty or parent mutations", () => {
    expect(productUpdateSchema.parse({ status: "active" })).toEqual({
      status: "active",
    });
    expect(() => productUpdateSchema.parse({})).toThrow();
    expect(() => categoryUpdateSchema.parse({ parentId: null })).toThrow();
    expect(
      categoryCreateSchema.parse({
        name: "Audio",
        slug: "audio",
      }).status,
    ).toBe("draft");
  });

  it("canonicalizes SKU and rejects unsafe variant fields", () => {
    expect(
      variantCreateSchema.parse({
        sku: "cam-001",
        attributes: { color: " Black " },
      }).sku,
    ).toBe("CAM-001");
    expect(() =>
      variantCreateSchema.parse({
        sku: "CAM-001",
        attributes: { $where: "true" },
      }),
    ).toThrow();
  });

  it("allows explicit variant updates and clearing the price override", () => {
    expect(
      variantUpdateSchema.parse({
        sku: "cam-002",
        priceOverride: null,
        status: "archived",
      }),
    ).toEqual({
      sku: "CAM-002",
      priceOverride: null,
      status: "archived",
    });
    expect(() => variantUpdateSchema.parse({})).toThrow();
    expect(() => variantUpdateSchema.parse({ stock: 5 })).toThrow();
  });

  it("allows only bounded catalog search parameters", () => {
    expect(() =>
      catalogQuerySchema.parse({
        q: "camera",
        $where: "true",
      }),
    ).toThrow();
    expect(() => catalogQuerySchema.parse({ q: "x" })).toThrow();
    expect(catalogQuerySchema.parse({ sort: "price_asc" }).limit).toBe(20);
  });
});

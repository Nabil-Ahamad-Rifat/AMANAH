import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  authorize: vi.fn(),
  getStaffProduct: vi.fn(),
  processProductImage: vi.fn(),
  storeProductImage: vi.fn(),
  appendProductImage: vi.fn(),
}));

vi.mock("@/lib/auth/authorization", () => ({
  authorize: mocks.authorize,
}));

vi.mock("@/lib/catalog/images", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/catalog/images")>();
  return {
    ...actual,
    processProductImage: mocks.processProductImage,
    storeProductImage: mocks.storeProductImage,
  };
});

vi.mock("@/lib/catalog/repository", () => ({
  CatalogError: class CatalogError extends Error {
    constructor(readonly code: string) {
      super(code);
    }
  },
  appendProductImage: mocks.appendProductImage,
  getStaffProduct: mocks.getStaffProduct,
}));

import { POST } from "./route";

describe("product image upload route", () => {
  beforeEach(() => {
    mocks.authorize.mockReset();
    mocks.getStaffProduct.mockReset();
    mocks.processProductImage.mockReset();
    mocks.storeProductImage.mockReset();
    mocks.appendProductImage.mockReset();
  });

  it("rejects unauthenticated direct upload requests", async () => {
    mocks.authorize.mockResolvedValue({
      authorized: false,
      reason: "unauthenticated",
    });
    const response = await POST(
      new Request(
        "http://localhost:3000/api/admin/products/507f1f77bcf86cd799439011/images",
        {
          method: "POST",
        },
      ),
      { params: Promise.resolve({ id: "507f1f77bcf86cd799439011" }) },
    );
    expect(response.status).toBe(401);
  });

  it("rejects unexpected multipart fields before provider calls", async () => {
    mocks.authorize.mockResolvedValue({
      authorized: true,
      userId: "staff-id",
      role: "product_manager",
    });
    const form = new FormData();
    form.set("other", "unexpected");
    const response = await POST(
      new Request(
        "http://localhost:3000/api/admin/products/507f1f77bcf86cd799439011/images",
        {
          method: "POST",
          body: form,
        },
      ),
      { params: Promise.resolve({ id: "507f1f77bcf86cd799439011" }) },
    );
    expect(response.status).toBe(400);
    expect(mocks.storeProductImage).not.toHaveBeenCalled();
  });
});

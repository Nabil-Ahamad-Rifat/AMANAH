import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  authorize: vi.fn(),
  createProduct: vi.fn(),
  listStaffProducts: vi.fn(),
  logSecurityEvent: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/auth/authorization", () => ({
  authorize: mocks.authorize,
}));

vi.mock("@/lib/catalog/repository", () => ({
  CatalogError: class CatalogError extends Error {
    constructor(readonly code: string) {
      super(code);
    }
  },
  createProduct: mocks.createProduct,
  listStaffProducts: mocks.listStaffProducts,
}));

vi.mock("@/lib/server/security-audit", () => ({
  logSecurityEvent: mocks.logSecurityEvent,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

import { GET, POST } from "./route";

function request(body: unknown): Request {
  return new Request("http://localhost:3000/api/admin/products", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("admin product collection routes", () => {
  beforeEach(() => {
    mocks.authorize.mockReset();
    mocks.createProduct.mockReset();
    mocks.listStaffProducts.mockReset();
    mocks.logSecurityEvent.mockReset();
    mocks.revalidatePath.mockReset();
  });

  it("denies callers without product read permission", async () => {
    mocks.authorize.mockResolvedValue({
      authorized: false,
      reason: "forbidden",
    });
    const response = await GET(
      new Request("http://localhost:3000/api/admin/products"),
    );
    expect(response.status).toBe(403);
    expect(mocks.listStaffProducts).not.toHaveBeenCalled();
  });

  it("rejects stock fields and unknown mutation fields", async () => {
    mocks.authorize.mockResolvedValue({
      authorized: true,
      userId: "staff-id",
      role: "product_manager",
    });
    const response = await POST(
      request({
        name: "Camera",
        slug: "camera",
        categoryId: "507f1f77bcf86cd799439011",
        basePrice: 100,
        stock: 50,
      }),
    );
    expect(response.status).toBe(400);
    expect(mocks.createProduct).not.toHaveBeenCalled();
  });

  it("creates an allowlisted product and revalidates the public catalog", async () => {
    mocks.authorize.mockResolvedValue({
      authorized: true,
      userId: "staff-id",
      role: "product_manager",
    });
    mocks.createProduct.mockResolvedValue({
      id: "507f1f77bcf86cd799439011",
      slug: "camera",
      status: "draft",
    });

    const response = await POST(
      request({
        name: "Camera",
        slug: "Camera!",
        categoryId: "507f1f77bcf86cd799439011",
        basePrice: 100,
      }),
    );
    expect(response.status).toBe(201);
    expect(mocks.createProduct).toHaveBeenCalledWith(
      expect.objectContaining({ slug: "camera", currency: "BDT" }),
    );
    expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
      "product_created",
      expect.objectContaining({ actorId: "staff-id" }),
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/api/products");
  });
});

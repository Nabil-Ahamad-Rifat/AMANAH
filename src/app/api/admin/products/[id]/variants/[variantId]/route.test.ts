import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  authorize: vi.fn(),
  updateProductVariant: vi.fn(),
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
  updateProductVariant: mocks.updateProductVariant,
}));

vi.mock("@/lib/server/security-audit", () => ({
  logSecurityEvent: mocks.logSecurityEvent,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

import { PATCH } from "./route";

const params = {
  id: "507f1f77bcf86cd799439011",
  variantId: "507f1f77bcf86cd799439012",
};

function request(body: unknown): Request {
  return new Request(
    `http://localhost:3000/api/admin/products/${params.id}/variants/${params.variantId}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  );
}

describe("PATCH /api/admin/products/[id]/variants/[variantId]", () => {
  beforeEach(() => {
    mocks.authorize.mockReset();
    mocks.updateProductVariant.mockReset();
    mocks.logSecurityEvent.mockReset();
    mocks.revalidatePath.mockReset();
  });

  it("denies callers without product update permission", async () => {
    mocks.authorize.mockResolvedValue({
      authorized: false,
      reason: "forbidden",
    });

    const response = await PATCH(request({ status: "archived" }), {
      params: Promise.resolve(params),
    });

    expect(response.status).toBe(403);
    expect(mocks.updateProductVariant).not.toHaveBeenCalled();
  });

  it("archives a variant through the repository and records the mutation", async () => {
    mocks.authorize.mockResolvedValue({
      authorized: true,
      userId: "staff-id",
      role: "product_manager",
    });
    mocks.updateProductVariant.mockResolvedValue({
      id: params.variantId,
      productId: params.id,
      sku: "CAM-1",
      attributes: {},
      status: "archived",
    });

    const response = await PATCH(request({ status: "archived" }), {
      params: Promise.resolve(params),
    });

    expect(response.status).toBe(200);
    expect(mocks.updateProductVariant).toHaveBeenCalledWith(
      params.id,
      params.variantId,
      { status: "archived" },
    );
    expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
      "variant_archived",
      expect.objectContaining({ actorId: "staff-id" }),
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/api/products");
  });

  it("rejects unknown fields before repository calls", async () => {
    mocks.authorize.mockResolvedValue({
      authorized: true,
      userId: "staff-id",
      role: "product_manager",
    });

    const response = await PATCH(request({ stock: 5 }), {
      params: Promise.resolve(params),
    });

    expect(response.status).toBe(400);
    expect(mocks.updateProductVariant).not.toHaveBeenCalled();
  });
});

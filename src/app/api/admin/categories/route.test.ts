import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  authorize: vi.fn(),
  createCategory: vi.fn(),
  listStaffCategories: vi.fn(),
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
  createCategory: mocks.createCategory,
  listStaffCategories: mocks.listStaffCategories,
}));

vi.mock("@/lib/server/security-audit", () => ({
  logSecurityEvent: mocks.logSecurityEvent,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

import { POST } from "./route";

describe("POST /api/admin/categories", () => {
  beforeEach(() => {
    mocks.authorize.mockReset();
    mocks.createCategory.mockReset();
    mocks.logSecurityEvent.mockReset();
    mocks.revalidatePath.mockReset();
  });

  it("requires product create permission", async () => {
    mocks.authorize.mockResolvedValue({
      authorized: false,
      reason: "unauthenticated",
    });
    const response = await POST(
      new Request("http://localhost:3000/api/admin/categories", {
        method: "POST",
        body: "{}",
      }),
    );
    expect(response.status).toBe(401);
    expect(mocks.createCategory).not.toHaveBeenCalled();
  });

  it("rejects unknown category fields", async () => {
    mocks.authorize.mockResolvedValue({
      authorized: true,
      userId: "staff-id",
      role: "product_manager",
    });
    const response = await POST(
      new Request("http://localhost:3000/api/admin/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Audio", slug: "audio", $where: "true" }),
      }),
    );
    expect(response.status).toBe(400);
    expect(mocks.createCategory).not.toHaveBeenCalled();
  });
});

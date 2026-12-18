import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  authorize: vi.fn(),
  receiveStock: vi.fn(),
  adjustStock: vi.fn(),
  logSecurityEvent: vi.fn(),
}));

vi.mock("@/lib/auth/authorization", () => ({
  authorize: mocks.authorize,
}));

vi.mock("@/lib/inventory/repository", () => ({
  InventoryError: class InventoryError extends Error {
    constructor(readonly code: string) {
      super(code);
    }
  },
  adjustStock: mocks.adjustStock,
  disposeDamagedStock: vi.fn(),
  receiveStock: mocks.receiveStock,
  setOpeningBalance: vi.fn(),
  quarantineStock: vi.fn(),
  recordDamagedReturn: vi.fn(),
  recordSaleableReturn: vi.fn(),
  transferStock: vi.fn(),
}));

vi.mock("@/lib/server/security-audit", () => ({
  logSecurityEvent: mocks.logSecurityEvent,
}));

import { POST } from "./route";

function request(
  body: unknown,
  idempotencyKey = "inventory-operation-001",
): Request {
  return new Request("http://localhost:3000/api/admin/inventory/operations", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify(body),
  });
}

describe("POST /api/admin/inventory/operations", () => {
  beforeEach(() => {
    mocks.authorize.mockReset();
    mocks.receiveStock.mockReset();
    mocks.adjustStock.mockReset();
    mocks.logSecurityEvent.mockReset();
  });

  it("requires the operation-specific permission", async () => {
    mocks.authorize.mockResolvedValue({
      authorized: false,
      reason: "forbidden",
    });

    const response = await POST(
      request({
        type: "receive",
        variantId: "507f1f77bcf86cd799439011",
        locationCode: "MAIN",
        quantity: 3,
        reason: "Initial stock",
      }),
    );

    expect(response.status).toBe(403);
    expect(mocks.authorize).toHaveBeenCalledWith("inventory.receive");
    expect(mocks.receiveStock).not.toHaveBeenCalled();
  });

  it("requires an idempotency key before writing stock", async () => {
    mocks.authorize.mockResolvedValue({
      authorized: true,
      userId: "inventory-user",
      role: "inventory_manager",
    });

    const response = await POST(
      request(
        {
          type: "receive",
          variantId: "507f1f77bcf86cd799439011",
          locationCode: "MAIN",
          quantity: 3,
          reason: "Delivery received",
        },
        "short",
      ),
    );

    expect(response.status).toBe(400);
    expect(mocks.receiveStock).not.toHaveBeenCalled();
  });

  it("records a validated receive operation and emits a safe audit event", async () => {
    mocks.authorize.mockResolvedValue({
      authorized: true,
      userId: "inventory-user",
      role: "inventory_manager",
    });
    mocks.receiveStock.mockResolvedValue({
      variantId: "507f1f77bcf86cd799439011",
      locationCode: "MAIN",
      onHand: 3,
      reserved: 0,
      damaged: 0,
      available: 3,
      updatedAt: "2026-12-17T00:00:00.000Z",
    });

    const response = await POST(
      request({
        type: "receive",
        variantId: "507f1f77bcf86cd799439011",
        locationCode: "main",
        quantity: 3,
        reason: "Delivery received",
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.receiveStock).toHaveBeenCalledWith(
      {
        variantId: "507f1f77bcf86cd799439011",
        locationCode: "MAIN",
        quantity: 3,
        reason: "Delivery received",
      },
      "inventory-operation-001",
      "inventory-user",
    );
    expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
      "inventory_received",
      expect.objectContaining({ actorId: "inventory-user" }),
    );
  });

  it("rejects client-supplied balance fields", async () => {
    mocks.authorize.mockResolvedValue({
      authorized: true,
      userId: "inventory-user",
      role: "inventory_manager",
    });

    const response = await POST(
      request({
        type: "receive",
        variantId: "507f1f77bcf86cd799439011",
        locationCode: "MAIN",
        quantity: 3,
        reason: "Delivery received",
        onHand: 999,
      }),
    );

    expect(response.status).toBe(400);
    expect(mocks.receiveStock).not.toHaveBeenCalled();
  });
});

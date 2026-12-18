import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  expirePendingReservations: vi.fn(),
  logSecurityEvent: vi.fn(),
}));

vi.mock("@/lib/inventory/repository", () => ({
  InventoryError: class InventoryError extends Error {
    constructor(readonly code: string) {
      super(code);
    }
  },
  expirePendingReservations: mocks.expirePendingReservations,
}));

vi.mock("@/lib/server/environment", () => ({
  getServerEnvironment: () => ({
    INVENTORY_CRON_SECRET: "inventory-cron-secret-that-is-long-enough",
  }),
}));

vi.mock("@/lib/server/security-audit", () => ({
  logSecurityEvent: mocks.logSecurityEvent,
}));

import { POST } from "./route";

describe("POST /api/internal/inventory/expire", () => {
  beforeEach(() => {
    mocks.expirePendingReservations.mockReset();
    mocks.logSecurityEvent.mockReset();
  });

  it("rejects callers without the configured bearer secret", async () => {
    const response = await POST(
      new Request("http://localhost:3000/api/internal/inventory/expire", {
        method: "POST",
      }),
    );

    expect(response.status).toBe(401);
    expect(mocks.expirePendingReservations).not.toHaveBeenCalled();
  });

  it("runs a bounded expiry batch and reports incomplete work as retryable", async () => {
    mocks.expirePendingReservations.mockResolvedValue({
      processed: 4,
      failedIds: ["reservation-id"],
    });

    const response = await POST(
      new Request("http://localhost:3000/api/internal/inventory/expire", {
        method: "POST",
        headers: {
          Authorization: "Bearer inventory-cron-secret-that-is-long-enough",
        },
      }),
    );

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      processed: 4,
      failedCount: 1,
    });
    expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
      "inventory_expiry_run",
      { actorId: "inventory-worker" },
    );
  });
});

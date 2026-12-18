import { describe, expect, it, vi } from "vitest";
import {
  inventoryAdjustmentSchema,
  inventoryTransferSchema,
  stockReservationSchema,
} from "./contracts";
import {
  applyBalanceDelta,
  canTransitionReservation,
  getAvailableQuantity,
} from "./policy";

vi.mock("server-only", () => ({}));

const variantId = "507f1f77bcf86cd799439011";

describe("inventory contracts and invariants", () => {
  it("normalizes location codes and bounds reservation lines", () => {
    const parsed = stockReservationSchema.parse({
      correlationId: "checkout-attempt-1",
      lines: [{ variantId, locationCode: "main", quantity: 2 }],
    });
    expect(parsed.lines[0].locationCode).toBe("MAIN");
    expect(() =>
      stockReservationSchema.parse({
        correlationId: "attempt",
        lines: [
          { variantId, locationCode: "MAIN", quantity: 1 },
          { variantId, locationCode: "main", quantity: 1 },
        ],
      }),
    ).toThrow();
    expect(() =>
      stockReservationSchema.parse({
        correlationId: "attempt",
        lines: [{ variantId, locationCode: "MAIN", quantity: 1_001 }],
      }),
    ).toThrow();
    expect(() =>
      stockReservationSchema.parse({
        correlationId: "attempt",
        lines: Array.from({ length: 21 }, () => ({
          variantId,
          locationCode: "MAIN",
          quantity: 1,
        })),
      }),
    ).toThrow();
  });

  it("rejects zero adjustments, unsafe fields, and same-location transfers", () => {
    expect(() =>
      inventoryAdjustmentSchema.parse({
        variantId,
        locationCode: "MAIN",
        quantityDelta: 0,
        reason: "Correction",
      }),
    ).toThrow();
    expect(() =>
      inventoryTransferSchema.parse({
        variantId,
        sourceLocationCode: "MAIN",
        destinationLocationCode: "main",
        quantity: 1,
        reason: "Relocation",
      }),
    ).toThrow();
    expect(() =>
      inventoryAdjustmentSchema.parse({
        variantId,
        locationCode: "MAIN",
        quantityDelta: 1,
        reason: "Correction",
        onHand: 100,
      }),
    ).toThrow();
  });

  it("calculates availability and prevents invalid balance transitions", () => {
    const balance = { onHand: 10, reserved: 2, damaged: 1 };
    expect(getAvailableQuantity(balance)).toBe(7);
    expect(
      applyBalanceDelta(balance, { onHand: 0, reserved: 2, damaged: 0 }),
    ).toEqual({ onHand: 10, reserved: 4, damaged: 1 });
    expect(() =>
      applyBalanceDelta(balance, { onHand: -8, reserved: 0, damaged: 0 }),
    ).toThrow();
    expect(() =>
      applyBalanceDelta(
        { onHand: Number.MAX_SAFE_INTEGER, reserved: 0, damaged: 0 },
        { onHand: 1, reserved: 0, damaged: 0 },
      ),
    ).toThrow();
    expect(canTransitionReservation("pending", "expired")).toBe(true);
    expect(canTransitionReservation("released", "committed")).toBe(false);
  });
});

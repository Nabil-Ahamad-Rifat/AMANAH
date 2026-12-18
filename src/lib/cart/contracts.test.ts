import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import {
  cartLineMutationSchema,
  cartQuantitySchema,
  couponAttachSchema,
  couponCreateSchema,
  deliveryQuoteSchema,
  deliveryZoneCreateSchema,
} from "@/lib/cart/contracts";

describe("cart contracts", () => {
  it("accepts bounded cart quantities and canonicalizes coupon codes", () => {
    expect(
      cartLineMutationSchema.parse({
        variantId: "507f1f77bcf86cd799439011",
        quantity: 2,
      }),
    ).toEqual({
      variantId: "507f1f77bcf86cd799439011",
      quantity: 2,
    });
    expect(cartQuantitySchema.safeParse({ quantity: 1001 }).success).toBe(
      false,
    );
    expect(couponAttachSchema.parse({ code: " save10 " }).code).toBe("SAVE10");
  });

  it("rejects unknown keys and invalid coupon dates", () => {
    expect(
      cartLineMutationSchema.safeParse({
        variantId: "507f1f77bcf86cd799439011",
        quantity: 1,
        price: 100,
      }).success,
    ).toBe(false);
    expect(
      couponCreateSchema.safeParse({
        code: "SAVE10",
        type: "percentage",
        amount: 10_001,
        startsAt: "2026-01-02T00:00:00Z",
        endsAt: "2026-01-01T00:00:00Z",
      }).success,
    ).toBe(false);
  });

  it("validates delivery quotes and zones", () => {
    expect(
      deliveryQuoteSchema.parse({
        districtCode: "dhaka",
        areaCode: "mirpur",
      }),
    ).toEqual({ districtCode: "DHAKA", areaCode: "MIRPUR" });
    expect(
      deliveryZoneCreateSchema.safeParse({
        districtCode: "DHAKA",
        areaCode: "MIRPUR",
        codEnabled: true,
        baseFee: 60,
        unexpected: true,
      }).success,
    ).toBe(false);
  });
});

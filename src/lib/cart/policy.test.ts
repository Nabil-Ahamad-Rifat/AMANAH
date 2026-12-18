import { describe, expect, it } from "vitest";
import { calculateCouponDiscount, calculateSubtotal } from "@/lib/cart/policy";

describe("cart integer pricing policy", () => {
  it("calculates a subtotal from server unit prices", () => {
    expect(
      calculateSubtotal([
        { variantId: "a", quantity: 2, unitPrice: 4990 },
        { variantId: "b", quantity: 1, unitPrice: 1250 },
      ]),
    ).toBe(11230);
  });

  it("rounds percentage discounts down and applies fixed/maximum caps", () => {
    expect(
      calculateCouponDiscount({
        subtotal: 10001,
        eligibleSubtotal: 10001,
        type: "percentage",
        amount: 3333,
      }),
    ).toBe(3333);
    expect(
      calculateCouponDiscount({
        subtotal: 1000,
        eligibleSubtotal: 1000,
        type: "fixed",
        amount: 1500,
        maximumDiscount: 1200,
      }),
    ).toBe(1000);
  });

  it("does not discount ineligible totals", () => {
    expect(
      calculateCouponDiscount({
        subtotal: 500,
        eligibleSubtotal: 0,
        type: "fixed",
        amount: 100,
      }),
    ).toBe(0);
  });
});

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  bangladeshPhoneSchema,
  checkoutSchema,
  gmailSchema,
  idempotencyKeySchema,
  orderTransitionSchema,
} from "@/lib/orders/contracts";

describe("order contracts", () => {
  it("normalizes Bangladesh phones and validates Gmail", () => {
    expect(bangladeshPhoneSchema.parse("01712345678")).toBe("+8801712345678");
    expect(gmailSchema.parse("USER@gmail.com")).toBe("user@gmail.com");
    expect(gmailSchema.safeParse("user@example.com").success).toBe(false);
    expect(bangladeshPhoneSchema.safeParse("01212345678").success).toBe(false);
  });

  it("accepts strict checkout and rejects submitted prices", () => {
    expect(
      checkoutSchema.safeParse({
        fullName: "Customer",
        phone: "01712345678",
        email: "customer@gmail.com",
        districtCode: "Dhaka",
        areaCode: "Mirpur",
        address: "House 1",
        codConfirmed: true,
        captchaToken: "test-token",
        price: 1,
      }).success,
    ).toBe(false);
  });

  it("bounds idempotency keys and transition states", () => {
    expect(idempotencyKeySchema.safeParse("order:1234").success).toBe(true);
    expect(idempotencyKeySchema.safeParse("short").success).toBe(false);
    expect(orderTransitionSchema.parse({ state: "confirmed" })).toEqual({
      state: "confirmed",
    });
  });
});

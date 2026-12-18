import { describe, expect, it } from "vitest";
import {
  canTransitionOrder,
  fingerprintCheckout,
  sha256TrackingToken,
} from "@/lib/orders/policy";

describe("order policy", () => {
  it("allows only legal state transitions", () => {
    expect(canTransitionOrder("pending_confirmation", "confirmed")).toBe(true);
    expect(canTransitionOrder("pending_confirmation", "delivered")).toBe(false);
    expect(canTransitionOrder("delivered", "return_requested")).toBe(true);
    expect(canTransitionOrder("refunded", "confirmed")).toBe(false);
  });

  it("canonicalizes fingerprints and mismatches different requests", () => {
    const secret = "test-order-idempotency-secret";
    const first = fingerprintCheckout(secret, { b: 2, a: 1 });
    const second = fingerprintCheckout(secret, { a: 1, b: 2 });
    expect(first).toBe(second);
    expect(fingerprintCheckout(secret, { a: 1, b: 3 })).not.toBe(first);
  });

  it("stores only a stable hash representation for tracking tokens", () => {
    expect(sha256TrackingToken("secret-token")).toBe(
      sha256TrackingToken("secret-token"),
    );
    expect(sha256TrackingToken("secret-token")).not.toBe("secret-token");
  });
});

import { describe, expect, it } from "vitest";
import { isAuthorizedInventoryCronRequest } from "./cron-auth";

describe("inventory expiry authorization", () => {
  it("accepts only the exact configured bearer secret", () => {
    const secret = "inventory-cron-secret-that-is-long-enough";
    expect(isAuthorizedInventoryCronRequest(`Bearer ${secret}`, secret)).toBe(
      true,
    );
    expect(isAuthorizedInventoryCronRequest(`Bearer ${secret}x`, secret)).toBe(
      false,
    );
    expect(isAuthorizedInventoryCronRequest(null, secret)).toBe(false);
    expect(
      isAuthorizedInventoryCronRequest(`Bearer ${secret}`, undefined),
    ).toBe(false);
  });
});

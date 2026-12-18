import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import {
  createTrackingSessionCookie,
  verifyTrackingSessionCookie,
} from "@/lib/orders/tracking";

describe("order tracking sessions", () => {
  it("creates and verifies a short-lived tracking session", () => {
    const secret = "tracking-session-secret-at-least-32-characters";
    const cookie = createTrackingSessionCookie({
      publicReference: "abcdefghijklmnopqrstuvwxyz123456",
      orderId: "507f1f77bcf86cd799439011",
      secret,
      ttlSeconds: 60,
    });
    expect(verifyTrackingSessionCookie(cookie, secret)).toEqual({
      publicReference: "abcdefghijklmnopqrstuvwxyz123456",
      orderId: "507f1f77bcf86cd799439011",
    });
  });

  it("rejects a session signed with another secret", () => {
    const cookie = createTrackingSessionCookie({
      publicReference: "abcdefghijklmnopqrstuvwxyz123456",
      orderId: "507f1f77bcf86cd799439011",
      secret: "first-tracking-session-secret-32-characters",
    });
    expect(
      verifyTrackingSessionCookie(
        cookie,
        "second-tracking-session-secret-32-characters",
      ),
    ).toBeNull();
  });
});

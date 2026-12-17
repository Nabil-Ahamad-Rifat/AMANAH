import { describe, expect, it } from "vitest";
import {
  absoluteSessionLimitMs,
  freshSessionLimitMs,
  getSessionAgeMs,
  isAuthorizedForPermission,
  isSessionWithinLimits,
} from "./access-policy";
import { permissions, roles, type Permission, type Role } from "./permissions";

const now = Date.parse("2026-01-01T12:00:00.000Z");
const expectedPermissions: Record<Role, readonly Permission[]> = {
  super_admin: permissions,
  admin: permissions.filter(
    (permission) => permission !== "admin.roles.manage",
  ),
  product_manager: [
    "product.create",
    "product.read",
    "product.update",
    "product.delete",
  ],
  inventory_manager: [
    "inventory.read",
    "inventory.receive",
    "inventory.adjust",
    "inventory.audit",
  ],
  order_manager: [
    "order.read",
    "order.confirm",
    "order.cancel",
    "order.update_status",
  ],
  customer_support: ["order.read", "return.read"],
  accountant: [
    "order.read",
    "order.refund",
    "report.sales.read",
    "report.finance.read",
  ],
};

describe("server authorization policy", () => {
  it("accepts exact session boundaries and rejects future timestamps", () => {
    const sessionCreatedAt = new Date(now - absoluteSessionLimitMs);
    expect(getSessionAgeMs(sessionCreatedAt, now)).toBe(absoluteSessionLimitMs);
    expect(
      isSessionWithinLimits({
        sessionCreatedAt,
        now,
      }),
    ).toBe(true);
    expect(
      isSessionWithinLimits({
        sessionCreatedAt: new Date(now - freshSessionLimitMs),
        now,
        requireFreshSession: true,
      }),
    ).toBe(true);
    expect(getSessionAgeMs(new Date(now + 1), now)).toBeNull();
  });

  it("checks each permission independently across all staff roles", () => {
    for (const role of roles) {
      const expected = new Set(expectedPermissions[role]);
      for (const permission of permissions) {
        expect(
          isAuthorizedForPermission({
            role,
            twoFactorEnabled: true,
            permission,
            sessionCreatedAt: new Date(now - 60_000),
            now,
          }),
        ).toBe(expected.has(permission));
      }
    }
  });

  it("denies privileged access without verified MFA", () => {
    expect(
      isAuthorizedForPermission({
        role: "admin",
        twoFactorEnabled: false,
        permission: "product.read",
        sessionCreatedAt: new Date(now - 60_000),
        now,
      }),
    ).toBe(false);
  });

  it("enforces absolute and optional fresh-session limits", () => {
    const shared = {
      role: "product_manager",
      twoFactorEnabled: false,
      permission: "product.read" as const,
      now,
    };

    expect(
      isAuthorizedForPermission({
        ...shared,
        sessionCreatedAt: new Date(now - 8 * 60 * 60 * 1000 - 1),
      }),
    ).toBe(false);
    expect(
      isAuthorizedForPermission({
        ...shared,
        sessionCreatedAt: new Date(now - 6 * 60 * 1000),
        requireFreshSession: true,
      }),
    ).toBe(false);
    expect(
      isAuthorizedForPermission({
        ...shared,
        sessionCreatedAt: new Date(now - 6 * 60 * 1000),
      }),
    ).toBe(true);
  });

  it("rejects unknown roles and invalid session timestamps", () => {
    expect(
      isAuthorizedForPermission({
        role: "customer",
        twoFactorEnabled: true,
        permission: "product.read",
        sessionCreatedAt: new Date(now),
        now,
      }),
    ).toBe(false);
    expect(
      isAuthorizedForPermission({
        role: "product_manager",
        twoFactorEnabled: true,
        permission: "product.read",
        sessionCreatedAt: new Date(Number.NaN),
        now,
      }),
    ).toBe(false);
  });
});

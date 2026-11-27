import { describe, expect, it } from "vitest";
import {
  hasPermission,
  permissions,
  rolePermissions,
  roles,
  isRole,
  type Permission,
  type Role,
} from "./permissions";

describe("RBAC permissions", () => {
  const expectedPermissions = {
    super_admin: [...permissions],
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
  } satisfies Record<Role, readonly Permission[]>;

  it("matches the complete explicit permission matrix for every role", () => {
    for (const role of roles) {
      const expected = new Set<Permission>(expectedPermissions[role]);
      expect(rolePermissions[role]).toEqual(expectedPermissions[role]);
      for (const permission of permissions) {
        expect(hasPermission(role, permission)).toBe(expected.has(permission));
      }
    }
  });

  it("denies permissions without a role", () => {
    expect(hasPermission(undefined, "product.read")).toBe(false);
  });

  it("rejects unknown and customer roles", () => {
    expect(isRole("customer")).toBe(false);
    expect(isRole("root")).toBe(false);
    expect(isRole(undefined)).toBe(false);
    expect(isRole("super_admin")).toBe(true);
  });
});

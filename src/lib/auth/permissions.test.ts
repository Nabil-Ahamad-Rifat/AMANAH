import { describe, expect, it } from "vitest";
import {
  hasStaffPermission,
  rolesInvitedBy,
  staffRoleSchema,
} from "./permissions";

describe("staff permissions", () => {
  it("allows each role only its assigned operations", () => {
    expect(hasStaffPermission("product_manager", "product.update")).toBe(true);
    expect(hasStaffPermission("product_manager", "order.accept")).toBe(false);
    expect(hasStaffPermission("order_manager", "order.reject")).toBe(true);
    expect(hasStaffPermission("order_manager", "product.archive")).toBe(false);
    expect(hasStaffPermission("support", "order.read")).toBe(true);
    expect(hasStaffPermission("support", "staff.read")).toBe(false);
  });

  it("does not allow invited users to grant super-admin access", () => {
    expect(rolesInvitedBy("admin")).not.toContain("super_admin");
    expect(rolesInvitedBy("super_admin")).not.toContain("super_admin");
    expect(rolesInvitedBy("product_manager")).toEqual([]);
  });

  it("rejects unknown staff roles", () => {
    expect(staffRoleSchema.safeParse("customer").success).toBe(false);
  });
});

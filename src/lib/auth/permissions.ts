import { z } from "zod";

export const staffRoleSchema = z.enum([
  "super_admin",
  "admin",
  "product_manager",
  "inventory_manager",
  "order_manager",
  "support",
  "finance",
]);

export type StaffRole = z.infer<typeof staffRoleSchema>;

export const staffPermissions = {
  super_admin: [
    "staff.invite",
    "staff.manage",
    "staff.read",
    "product.read",
    "product.create",
    "product.update",
    "product.archive",
    "order.read",
    "order.accept",
    "order.reject",
    "courier.configure",
    "report.read",
    "audit.read",
  ],
  admin: [
    "staff.invite",
    "staff.read",
    "product.read",
    "product.create",
    "product.update",
    "product.archive",
    "order.read",
    "order.accept",
    "order.reject",
    "courier.configure",
    "report.read",
  ],
  product_manager: [
    "product.read",
    "product.create",
    "product.update",
    "product.archive",
  ],
  inventory_manager: ["product.read"],
  order_manager: [
    "product.read",
    "order.read",
    "order.accept",
    "order.reject",
    "courier.configure",
  ],
  support: ["product.read", "order.read"],
  finance: ["order.read", "report.read"],
} as const;

export type StaffPermission =
  (typeof staffPermissions)[StaffRole][number];

export function hasStaffPermission(
  role: StaffRole,
  permission: StaffPermission,
): boolean {
  return (
    staffPermissions[role] as readonly StaffPermission[]
  ).includes(permission);
}

export function rolesInvitedBy(role: StaffRole): StaffRole[] {
  if (role === "super_admin") {
    return [
      "admin",
      "product_manager",
      "inventory_manager",
      "order_manager",
      "support",
      "finance",
    ];
  }
  if (role === "admin") {
    return [
      "product_manager",
      "inventory_manager",
      "order_manager",
      "support",
      "finance",
    ];
  }
  return [];
}

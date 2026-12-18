export const permissions = [
  "product.create",
  "product.read",
  "product.update",
  "product.delete",
  "inventory.read",
  "inventory.receive",
  "inventory.adjust",
  "inventory.audit",
  "coupon.manage",
  "delivery.manage",
  "order.read",
  "order.confirm",
  "order.cancel",
  "order.update_status",
  "order.refund",
  "return.read",
  "return.approve",
  "return.reject",
  "report.sales.read",
  "report.finance.read",
  "admin.users.manage",
  "admin.roles.manage",
  "admin.audit.read",
] as const;

export type Permission = (typeof permissions)[number];

export const roles = [
  "super_admin",
  "admin",
  "product_manager",
  "inventory_manager",
  "order_manager",
  "customer_support",
  "accountant",
] as const;

export type Role = (typeof roles)[number];

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && roles.includes(value as Role);
}

export const rolePermissions: Record<Role, readonly Permission[]> = {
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

export function hasPermission(
  role: Role | undefined,
  permission: Permission,
): boolean {
  return role ? rolePermissions[role].includes(permission) : false;
}

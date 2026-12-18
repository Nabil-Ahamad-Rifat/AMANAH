import "server-only";

import type { Permission, Role } from "@/lib/auth/permissions";

export type SecurityEvent =
  | "authentication_succeeded"
  | "auth_api_error"
  | "login_failed"
  | "authorization_denied"
  | "password_reset_completed"
  | "password_reset_requested"
  | "role_changed"
  | "session_revoked"
  | "product_created"
  | "product_updated"
  | "product_archived"
  | "product_image_added"
  | "product_image_removed"
  | "product_image_orphaned"
  | "variant_created"
  | "variant_updated"
  | "variant_archived"
  | "category_created"
  | "category_updated"
  | "category_archived"
  | "inventory_location_created"
  | "inventory_location_updated"
  | "inventory_opening_balance"
  | "inventory_received"
  | "inventory_adjusted"
  | "inventory_quarantined"
  | "inventory_disposed"
  | "inventory_returned"
  | "inventory_transferred"
  | "inventory_expiry_run"
  | "coupon_created"
  | "delivery_zone_created"
  | "order_created"
  | "order_state_changed"
  | "tracking_session_created"
  | "tracking_lookup_denied"
  | "order_contact_lookup"
  | "tracking_token_revoked";

export function logSecurityEvent(
  event: SecurityEvent,
  details: {
    actorId?: string;
    errorName?: string;
    permission?: Permission;
    role?: Role;
    targetId?: string;
  },
): void {
  console.info(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: "info",
      event,
      ...(details.actorId ? { actorId: details.actorId } : {}),
      ...(details.errorName ? { errorName: details.errorName } : {}),
      ...(details.permission ? { permission: details.permission } : {}),
      ...(details.role ? { role: details.role } : {}),
      ...(details.targetId ? { targetId: details.targetId } : {}),
    }),
  );
}

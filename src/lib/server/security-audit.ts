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
  | "session_revoked";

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

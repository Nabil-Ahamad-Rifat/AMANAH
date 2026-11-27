import "server-only";

import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { isRole, type Permission, type Role } from "@/lib/auth/permissions";
import { isAuthorizedForPermission } from "@/lib/auth/access-policy";
import { logSecurityEvent } from "@/lib/server/security-audit";

export type AuthorizationResult =
  | { authorized: true; userId: string; role: Role }
  | { authorized: false; reason: "unauthenticated" | "forbidden" };

export async function authorize(
  permission: Permission,
  requireFreshSession = false,
): Promise<AuthorizationResult> {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    return { authorized: false, reason: "unauthenticated" };
  }

  const role = session.user.role;
  if (!isRole(role)) {
    logSecurityEvent("authorization_denied", {
      actorId: session.user.id,
      permission,
    });
    return { authorized: false, reason: "forbidden" };
  }

  const sessionCreatedAt = new Date(session.session.createdAt);
  if (
    !isAuthorizedForPermission({
      role,
      twoFactorEnabled: session.user.twoFactorEnabled === true,
      permission,
      sessionCreatedAt,
      now: Date.now(),
      requireFreshSession,
    })
  ) {
    logSecurityEvent("authorization_denied", {
      actorId: session.user.id,
      permission,
    });
    return { authorized: false, reason: "forbidden" };
  }

  return {
    authorized: true,
    userId: session.user.id,
    role,
  };
}

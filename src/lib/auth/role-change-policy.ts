import type { Role } from "./permissions";

export type RoleChangePolicyResult =
  | { allowed: true }
  | {
      allowed: false;
      reason: "last_super_admin" | "mfa_required";
    };

export function evaluateRoleChangePolicy(input: {
  currentRole: unknown;
  targetRole: Role;
  targetMfaEnabled: boolean;
  superAdminCount: number;
}):
  | { allowed: true }
  | {
      allowed: false;
      reason: "last_super_admin" | "mfa_required";
    } {
  if (
    (input.targetRole === "admin" || input.targetRole === "super_admin") &&
    input.targetMfaEnabled !== true
  ) {
    return { allowed: false, reason: "mfa_required" };
  }

  if (
    input.currentRole === "super_admin" &&
    input.targetRole !== "super_admin" &&
    input.superAdminCount <= 1
  ) {
    return { allowed: false, reason: "last_super_admin" };
  }

  return { allowed: true };
}

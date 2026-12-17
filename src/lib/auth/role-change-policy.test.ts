import { describe, expect, it } from "vitest";
import { evaluateRoleChangePolicy } from "./role-change-policy";

describe("role change policy", () => {
  it("requires MFA for privileged target roles", () => {
    expect(
      evaluateRoleChangePolicy({
        currentRole: "customer_support",
        targetRole: "admin",
        targetMfaEnabled: false,
        superAdminCount: 1,
      }),
    ).toEqual({ allowed: false, reason: "mfa_required" });
  });

  it("prevents demoting the last super admin", () => {
    expect(
      evaluateRoleChangePolicy({
        currentRole: "super_admin",
        targetRole: "admin",
        targetMfaEnabled: true,
        superAdminCount: 1,
      }),
    ).toEqual({ allowed: false, reason: "last_super_admin" });
  });

  it("allows demotion when another super admin exists", () => {
    expect(
      evaluateRoleChangePolicy({
        currentRole: "super_admin",
        targetRole: "admin",
        targetMfaEnabled: true,
        superAdminCount: 2,
      }),
    ).toEqual({ allowed: true });
  });

  it("allows assigning an unprivileged role", () => {
    expect(
      evaluateRoleChangePolicy({
        currentRole: "customer_support",
        targetRole: "accountant",
        targetMfaEnabled: false,
        superAdminCount: 1,
      }),
    ).toEqual({ allowed: true });
  });
});

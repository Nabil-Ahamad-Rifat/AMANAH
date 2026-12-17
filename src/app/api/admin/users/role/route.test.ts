import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  authorize: vi.fn(),
  changeUserRole: vi.fn(),
  logSecurityEvent: vi.fn(),
}));

vi.mock("@/lib/auth/authorization", () => ({
  authorize: mocks.authorize,
}));

vi.mock("@/lib/auth/role-management", () => ({
  changeUserRole: mocks.changeUserRole,
}));

vi.mock("@/lib/server/security-audit", () => ({
  logSecurityEvent: mocks.logSecurityEvent,
}));

import { POST } from "./route";

function roleRequest(body: unknown): Request {
  return new Request("http://localhost:3000/api/admin/users/role", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/admin/users/role", () => {
  beforeEach(() => {
    mocks.authorize.mockReset();
    mocks.changeUserRole.mockReset();
    mocks.logSecurityEvent.mockReset();
  });

  it("returns 401 for unauthenticated callers", async () => {
    mocks.authorize.mockResolvedValue({
      authorized: false,
      reason: "unauthenticated",
    });

    const response = await POST(
      roleRequest({
        userId: "507f1f77bcf86cd799439011",
        role: "admin",
      }),
    );

    expect(response.status).toBe(401);
  });

  it("returns 403 for callers without role management permission", async () => {
    mocks.authorize.mockResolvedValue({
      authorized: false,
      reason: "forbidden",
    });

    const response = await POST(
      roleRequest({
        userId: "507f1f77bcf86cd799439011",
        role: "admin",
      }),
    );

    expect(response.status).toBe(403);
  });

  it("rejects malformed and unknown fields", async () => {
    mocks.authorize.mockResolvedValue({
      authorized: true,
      userId: "super-admin",
      role: "super_admin",
    });

    for (const body of [
      { userId: "", role: "admin" },
      { userId: "507f1f77bcf86cd799439011", role: "unknown" },
      {
        userId: "507f1f77bcf86cd799439011",
        role: "admin",
        extra: true,
      },
    ]) {
      const response = await POST(roleRequest(body));
      expect(response.status).toBe(400);
    }
    expect(mocks.changeUserRole).not.toHaveBeenCalled();
  });

  it("returns 409 for MFA and last-super-admin constraints", async () => {
    mocks.authorize.mockResolvedValue({
      authorized: true,
      userId: "super-admin",
      role: "super_admin",
    });
    mocks.changeUserRole
      .mockResolvedValueOnce({
        changed: false,
        reason: "mfa_required",
      })
      .mockResolvedValueOnce({
        changed: false,
        reason: "last_super_admin",
      });

    for (const role of ["admin", "customer_support"]) {
      const response = await POST(
        roleRequest({
          userId: "507f1f77bcf86cd799439011",
          role,
        }),
      );
      expect(response.status).toBe(409);
    }
  });

  it("updates a role and writes audit events", async () => {
    mocks.authorize.mockResolvedValue({
      authorized: true,
      userId: "super-admin",
      role: "super_admin",
    });
    mocks.changeUserRole.mockResolvedValue({
      changed: true,
      updated: true,
    });

    const response = await POST(
      roleRequest({
        userId: "507f1f77bcf86cd799439011",
        role: "accountant",
      }),
    );

    expect(response.status).toBe(200);
    expect(mocks.changeUserRole).toHaveBeenCalledWith(
      "507f1f77bcf86cd799439011",
      "accountant",
    );
    expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
      "role_changed",
      expect.objectContaining({
        actorId: "super-admin",
        targetId: "507f1f77bcf86cd799439011",
        role: "accountant",
      }),
    );
  });
});

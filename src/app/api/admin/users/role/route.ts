import { z } from "zod";
import { authorize } from "@/lib/auth/authorization";
import { changeUserRole } from "@/lib/auth/role-management";
import { roles } from "@/lib/auth/permissions";
import { logSecurityEvent } from "@/lib/server/security-audit";

const roleChangeSchema = z
  .object({
    userId: z.string().min(1).max(128),
    role: z.enum(roles),
  })
  .strict();

export async function POST(request: Request) {
  const authorization = await authorize("admin.roles.manage", true);
  if (!authorization.authorized) {
    return Response.json(
      { error: authorization.reason },
      {
        status: authorization.reason === "unauthenticated" ? 401 : 403,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return Response.json(
      { error: "invalid_request" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const parsed = roleChangeSchema.safeParse(input);
  if (!parsed.success) {
    return Response.json(
      { error: "invalid_request" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const result = await changeUserRole(parsed.data.userId, parsed.data.role);
  if (!result.changed) {
    const status = result.reason === "not_found" ? 404 : 409;
    return Response.json(
      { error: result.reason },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!result.updated) {
    return Response.json(
      { status: "unchanged" },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  logSecurityEvent("role_changed", {
    actorId: authorization.userId,
    role: parsed.data.role,
    targetId: parsed.data.userId,
  });
  logSecurityEvent("session_revoked", {
    actorId: authorization.userId,
    targetId: parsed.data.userId,
  });

  return Response.json(
    { status: "updated" },
    { headers: { "Cache-Control": "no-store" } },
  );
}

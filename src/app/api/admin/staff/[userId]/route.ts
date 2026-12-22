import mongoose from "mongoose";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeStaffRequest } from "@/lib/auth/route-guard";
import { AdminAuditEvent, StaffAccount, staffRoleSchema } from "@/lib/auth/staff";
import { connectToMongo } from "@/lib/server/db/mongoose";

const updateSchema = z
  .object({
    role: staffRoleSchema.optional(),
    status: z.enum(["active", "suspended"]).optional(),
  })
  .strict()
  .refine((value) => value.role !== undefined || value.status !== undefined);

type RouteContext = { params: Promise<{ userId: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const authorization = await authorizeStaffRequest(request, "staff.manage");
  if (authorization.response || !authorization.staff) {
    return authorization.response;
  }
  const { userId } = await context.params;
  if (!userId || userId.length > 128 || userId === authorization.staff.user.id) {
    return NextResponse.json(
      { error: "This staff account cannot be changed." },
      { status: 400 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 },
    );
  }
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Staff changes are invalid.", issues: parsed.error.issues },
      { status: 400 },
    );
  }
  if (parsed.data.role === "super_admin") {
    return NextResponse.json(
      { error: "Super administrator assignment is only available during bootstrap." },
      { status: 403 },
    );
  }

  await connectToMongo();
  const member = await StaffAccount.findOne({ userId }).exec();
  if (!member) {
    return NextResponse.json({ error: "Staff account not found." }, { status: 404 });
  }
  if (member.role === "super_admin") {
    return NextResponse.json(
      { error: "The bootstrap super administrator cannot be changed here." },
      { status: 403 },
    );
  }

  const before = { role: member.role, status: member.status };
  if (parsed.data.role) member.role = parsed.data.role;
  if (parsed.data.status) member.status = parsed.data.status;
  await member.save();

  await AdminAuditEvent.create({
    actorUserId: authorization.staff.user.id,
    actorRole: authorization.staff.role,
    action: "staff.access.update",
    resourceType: "staff_account",
    resourceId: userId,
    reason: `${before.role}/${before.status} -> ${member.role}/${member.status}`,
    requestId: request.headers.get("x-request-id") ?? undefined,
  });

  await mongoose.connection.collection("session").deleteMany({ userId });
  return NextResponse.json({
    member: {
      userId: member.userId,
      email: member.email,
      role: member.role,
      status: member.status,
    },
  });
}

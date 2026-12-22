import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizeStaffRequest } from "@/lib/auth/route-guard";
import {
  AdminAuditEvent,
  rolesInvitedBy,
  staffRoleSchema,
  StaffInvitation,
} from "@/lib/auth/staff";
import { sendStaffInvitation } from "@/lib/auth/mailer";
import { connectToMongo } from "@/lib/server/db/mongoose";
import { getServerEnvironment } from "@/lib/server/environment";

const inviteInputSchema = z
  .object({
    email: z.string().trim().email().max(254).transform((email) => email.toLowerCase()),
    role: staffRoleSchema,
  })
  .strict();

export async function POST(request: Request) {
  const authorization = await authorizeStaffRequest(request, "staff.invite");
  if (authorization.response || !authorization.staff) {
    return authorization.response;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
  }
  const parsed = inviteInputSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invitation details are invalid.", issues: parsed.error.issues },
      { status: 400 },
    );
  }
  if (!rolesInvitedBy(authorization.staff.role).includes(parsed.data.role)) {
    return NextResponse.json(
      { error: "You cannot grant that staff role." },
      { status: 403 },
    );
  }

  await connectToMongo();
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const [invitation] = await StaffInvitation.create([
    {
      email: parsed.data.email,
      role: parsed.data.role,
      tokenHash,
      invitedBy: authorization.staff.user.id,
      expiresAt,
    },
  ]);
  const invitationUrl = new URL("/invite", getServerEnvironment().APP_ORIGIN);
  invitationUrl.searchParams.set("token", token);

  try {
    await sendStaffInvitation(parsed.data.email, invitationUrl.toString());
  } catch (error) {
    await StaffInvitation.updateOne(
      { _id: invitation._id, acceptedAt: null },
      { $set: { revokedAt: new Date() } },
    );
    console.error(
      "Staff invitation email could not be delivered.",
      error instanceof Error ? error.name : "unknown error",
    );
    return NextResponse.json(
      { error: "Invitation email could not be delivered. Check SMTP configuration." },
      { status: 503 },
    );
  }

  await AdminAuditEvent.create({
    actorUserId: authorization.staff.user.id,
    actorRole: authorization.staff.role,
    action: "staff.invite",
    resourceType: "staff_invitation",
    resourceId: invitation._id.toString(),
    requestId: request.headers.get("x-request-id") ?? undefined,
  });

  return NextResponse.json(
    { invitationId: invitation._id.toString(), role: invitation.role, expiresAt },
    { status: 201 },
  );
}

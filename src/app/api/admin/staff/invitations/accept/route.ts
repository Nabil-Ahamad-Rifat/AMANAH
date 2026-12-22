import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth/authorization";
import {
  AdminAuditEvent,
  StaffAccount,
  StaffInvitation,
} from "@/lib/auth/staff";
import { connectToMongo } from "@/lib/server/db/mongoose";

const acceptSchema = z.object({ token: z.string().min(32).max(128) }).strict();

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) {
    return NextResponse.json(
      { error: "Request origin is not allowed." },
      { status: 403 },
    );
  }
  const user = await getCurrentUser(request.headers);
  if (!user) {
    return NextResponse.json(
      { error: "Verified sign-in is required to accept an invitation." },
      { status: 401 },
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
  const parsed = acceptSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invitation token is invalid." }, { status: 400 });
  }

  await connectToMongo();
  const tokenHash = createHash("sha256")
    .update(parsed.data.token)
    .digest("hex");
  const transaction = await StaffAccount.startSession();
  let acceptedRole: string | undefined;

  try {
    await transaction.withTransaction(async () => {
      const existingStaff = await StaffAccount.exists({
        userId: user.id,
      }).session(transaction);
      if (existingStaff) {
        throw new Error("This account already has a staff assignment.");
      }

      const invitation = await StaffInvitation.findOneAndUpdate(
        {
          tokenHash,
          email: user.email.toLowerCase(),
          acceptedAt: null,
          revokedAt: null,
          expiresAt: { $gt: new Date() },
        },
        { $set: { acceptedAt: new Date() } },
        { new: true, session: transaction },
      );
      if (!invitation) throw new Error("Invitation is invalid or expired.");

      acceptedRole = invitation.role;
      await StaffAccount.create(
        [
          {
            userId: user.id,
            email: user.email,
            role: invitation.role,
            status: "active",
          },
        ],
        { session: transaction },
      );
      await AdminAuditEvent.create(
        [
          {
            actorUserId: user.id,
            actorRole: invitation.role,
            action: "staff.invitation.accept",
            resourceType: "staff_invitation",
            resourceId: invitation._id.toString(),
            requestId: request.headers.get("x-request-id") ?? undefined,
          },
        ],
        { session: transaction },
      );
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      return NextResponse.json(
        { error: "This account already has a staff assignment." },
        { status: 409 },
      );
    }
    if (error instanceof Error && error.message === "This account already has a staff assignment.") {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    if (error instanceof Error && error.message === "Invitation is invalid or expired.") {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    console.error("Could not accept staff invitation.", error);
    return NextResponse.json(
      { error: "Could not accept the invitation." },
      { status: 503 },
    );
  } finally {
    await transaction.endSession();
  }

  return NextResponse.json({ success: true, role: acceptedRole });
}

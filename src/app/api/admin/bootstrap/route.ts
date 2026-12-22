import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/authorization";
import {
  AdminAuditEvent,
  AdminBootstrapClaim,
  StaffAccount,
} from "@/lib/auth/staff";
import { connectToMongo } from "@/lib/server/db/mongoose";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    return NextResponse.json(
      { error: "Request origin is not allowed." },
      { status: 403 },
    );
  }

  const user = await getCurrentUser(request.headers);
  if (!user) {
    return NextResponse.json({ error: "Verified sign-in required." }, { status: 401 });
  }

  const initialAdminEmail = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase();
  if (!initialAdminEmail || user.email.toLowerCase() !== initialAdminEmail) {
    return NextResponse.json(
      { error: "This account is not eligible for initial administrator setup." },
      { status: 403 },
    );
  }

  await connectToMongo();
  const session = await StaffAccount.startSession();
  try {
    await session.withTransaction(async () => {
      const claimExists = await AdminBootstrapClaim.exists({
        key: "initial-super-admin",
      }).session(session);
      const staffExists = await StaffAccount.exists({}).session(session);
      if (claimExists || staffExists) {
        throw new Error("Initial administrator setup has already been claimed.");
      }

      await AdminBootstrapClaim.create(
        [{ key: "initial-super-admin", userId: user.id }],
        { session },
      );
      await StaffAccount.create(
        [
          {
            userId: user.id,
            email: user.email,
            role: "super_admin",
            status: "active",
          },
        ],
        { session },
      );
      await AdminAuditEvent.create(
        [
          {
            actorUserId: user.id,
            actorRole: "super_admin",
            action: "admin.bootstrap",
            resourceType: "staff_account",
            resourceId: user.id,
            requestId: request.headers.get("x-request-id") ?? undefined,
          },
        ],
        { session },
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
        { error: "Initial administrator setup has already been claimed." },
        { status: 409 },
      );
    }
    if (
      error instanceof Error &&
      error.message === "Initial administrator setup has already been claimed."
    ) {
      return NextResponse.json(
        { error: error.message },
        { status: 409 },
      );
    }
    console.error("Could not bootstrap initial administrator.", error);
    return NextResponse.json(
      { error: "Could not complete administrator setup." },
      { status: 503 },
    );
  } finally {
    await session.endSession();
  }

  return NextResponse.json({ success: true }, { status: 201 });
}

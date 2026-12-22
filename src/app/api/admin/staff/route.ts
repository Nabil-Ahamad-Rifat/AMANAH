import { NextResponse } from "next/server";
import { authorizeStaffRequest } from "@/lib/auth/route-guard";
import { StaffAccount } from "@/lib/auth/staff";
import { connectToMongo } from "@/lib/server/db/mongoose";

export async function GET(request: Request) {
  const authorization = await authorizeStaffRequest(request, "staff.read");
  if (authorization.response || !authorization.staff) {
    return authorization.response;
  }

  await connectToMongo();
  const members = await StaffAccount.find({})
    .select("userId email role status createdAt")
    .sort({ createdAt: -1 })
    .limit(200)
    .lean()
    .exec();
  return NextResponse.json({
    members: members.map((member) => ({
      userId: member.userId,
      email: member.email,
      role: member.role,
      status: member.status,
      createdAt: member.createdAt.toISOString(),
    })),
  });
}

import { notFound, redirect } from "next/navigation";
import { TeamManager } from "@/components/admin/TeamManager";
import { getCurrentStaff } from "@/lib/auth/authorization";
import { hasStaffPermission, rolesInvitedBy, StaffAccount } from "@/lib/auth/staff";
import { connectToMongo } from "@/lib/server/db/mongoose";

export const metadata = {
  title: "Staff access | AMANAH",
  robots: { index: false, follow: false },
};

export default async function TeamPage() {
  const staff = await getCurrentStaff();
  if (!staff) redirect("/auth/sign-in?audience=staff&next=/dashboard/team");
  if (!hasStaffPermission(staff.role, "staff.read")) notFound();

  await connectToMongo();
  const members = await StaffAccount.find({})
    .select("userId email role status createdAt")
    .sort({ createdAt: -1 })
    .limit(200)
    .lean()
    .exec();
  return (
    <TeamManager
      initialMembers={members.map((member) => ({
        userId: member.userId,
        email: member.email,
        role: member.role,
        status: member.status,
        createdAt: member.createdAt.toISOString(),
      }))}
      role={staff.role}
      invitationRoles={rolesInvitedBy(staff.role)}
    />
  );
}

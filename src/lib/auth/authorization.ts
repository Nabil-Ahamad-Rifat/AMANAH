import "server-only";

import { headers } from "next/headers";
import { connectToMongo } from "@/lib/server/db/mongoose";
import { getAuth } from "@/lib/auth/auth";
import {
  hasStaffPermission,
  StaffAccount,
  type StaffPermission,
  type StaffRole,
} from "@/lib/auth/staff";

export type AuthenticatedUser = {
  id: string;
  email: string;
  name: string;
  emailVerified: boolean;
};

export type AuthorizedStaff = {
  user: AuthenticatedUser;
  role: StaffRole;
};

export async function getCurrentUser(requestHeaders?: Headers) {
  const session = await getAuth().api.getSession({
    headers: requestHeaders ?? (await headers()),
  });
  if (!session || !session.user.emailVerified) return null;
  return {
    id: session.user.id,
    email: session.user.email,
    name: session.user.name,
    emailVerified: session.user.emailVerified,
  } satisfies AuthenticatedUser;
}

export async function getCurrentStaff(
  requestHeaders?: Headers,
): Promise<AuthorizedStaff | null> {
  const user = await getCurrentUser(requestHeaders);
  if (!user) return null;
  await connectToMongo();
  const staff = await StaffAccount.findOne({
    userId: user.id,
    status: "active",
  })
    .select("role")
    .lean()
    .exec();
  if (!staff) return null;
  return { user, role: staff.role as StaffRole };
}

export async function hasPermission(
  staff: AuthorizedStaff,
  permission: StaffPermission,
): Promise<boolean> {
  return hasStaffPermission(staff.role, permission);
}

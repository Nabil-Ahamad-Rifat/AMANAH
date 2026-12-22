import "server-only";

import { NextResponse } from "next/server";
import { getCurrentStaff } from "@/lib/auth/authorization";
import {
  hasStaffPermission,
  type StaffPermission,
} from "@/lib/auth/staff";

export async function authorizeStaffRequest(
  request: Request,
  permission: StaffPermission,
) {
  const origin = request.headers.get("origin");
  if (request.method !== "GET") {
    if (!origin || origin !== new URL(request.url).origin) {
      return {
        response: NextResponse.json(
          { error: "Request origin is not allowed." },
          { status: 403 },
        ),
        staff: null,
      };
    }
  }

  const staff = await getCurrentStaff(request.headers);
  if (!staff) {
    return {
      response: NextResponse.json(
        { error: "Staff sign-in is required." },
        { status: 401 },
      ),
      staff: null,
    };
  }

  if (!hasStaffPermission(staff.role, permission)) {
    return {
      response: NextResponse.json(
        { error: "You do not have permission to perform this action." },
        { status: 403 },
      ),
      staff: null,
    };
  }

  return { response: null, staff };
}

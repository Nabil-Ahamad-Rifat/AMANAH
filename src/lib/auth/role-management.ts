import "server-only";

import { MongoServerError, type ClientSession } from "mongodb";
import { authDatabase } from "@/lib/auth";
import { authMongoClient } from "@/lib/auth";
import { getServerEnvironment } from "@/lib/server/environment";
import type { Role } from "@/lib/auth/permissions";
import { evaluateRoleChangePolicy } from "@/lib/auth/role-change-policy";

export type RoleChangeResult =
  | { changed: true; updated: boolean }
  | {
      changed: false;
      reason: "not_found" | "last_super_admin" | "mfa_required";
    };

export async function changeUserRole(
  userId: string,
  role: Role,
): Promise<RoleChangeResult> {
  const updateRole = async (
    session?: ClientSession,
  ): Promise<RoleChangeResult> => {
    if (session) {
      await authDatabase
        .collection<{ _id: string; sequence: number }>("authLocks")
        .updateOne(
          { _id: "role-management" },
          { $inc: { sequence: 1 } },
          { session },
        );
    }

    const users = authDatabase.collection<{
      _id: string;
      role?: unknown;
      twoFactorEnabled?: boolean;
    }>("user");
    const target = await users.findOne(
      { _id: userId },
      { projection: { role: 1, twoFactorEnabled: 1 }, session },
    );

    if (!target) {
      return { changed: false, reason: "not_found" };
    }

    const superAdminCount =
      target.role === "super_admin" && role !== "super_admin"
        ? await users.countDocuments({ role: "super_admin" }, { session })
        : 0;
    const policy = evaluateRoleChangePolicy({
      currentRole: target.role,
      targetRole: role,
      targetMfaEnabled: target.twoFactorEnabled === true,
      superAdminCount,
    });
    if (!policy.allowed) {
      return { changed: false, reason: policy.reason };
    }

    if (target.role === role) {
      return { changed: true, updated: false };
    }

    const update = await users.updateOne(
      { _id: userId },
      { $set: { role, updatedAt: new Date() } },
      { session },
    );
    if (update.matchedCount === 0) {
      return { changed: false, reason: "not_found" };
    }

    await authDatabase
      .collection<{ userId: string }>("session")
      .deleteMany({ userId }, { session });
    return { changed: true, updated: true };
  };

  if (getServerEnvironment().APP_ENVIRONMENT !== "production") {
    return updateRole();
  }

  try {
    await authDatabase
      .collection<{ _id: string; sequence: number }>("authLocks")
      .updateOne(
        { _id: "role-management" },
        { $setOnInsert: { sequence: 0 } },
        { upsert: true },
      );
  } catch (error) {
    if (!(error instanceof MongoServerError) || error.code !== 11000) {
      throw error;
    }
  }

  const session = authMongoClient.startSession();
  try {
    return await session.withTransaction(() => updateRole(session));
  } finally {
    await session.endSession();
  }
}

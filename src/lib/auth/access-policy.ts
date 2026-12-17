import {
  hasPermission,
  isRole,
  type Permission,
  type Role,
} from "./permissions";

export const absoluteSessionLimitMs = 8 * 60 * 60 * 1000;
export const freshSessionLimitMs = 5 * 60 * 1000;

export function getSessionAgeMs(
  sessionCreatedAt: Date,
  now: number,
): number | null {
  const createdAt = sessionCreatedAt.getTime();
  if (!Number.isFinite(createdAt)) {
    return null;
  }

  const age = now - createdAt;
  return age >= 0 && Number.isFinite(age) ? age : null;
}

export function isSessionWithinLimits(input: {
  sessionCreatedAt: Date;
  now: number;
  requireFreshSession?: boolean;
}): boolean {
  const age = getSessionAgeMs(input.sessionCreatedAt, input.now);
  return (
    age !== null &&
    age <= absoluteSessionLimitMs &&
    (input.requireFreshSession !== true || age <= freshSessionLimitMs)
  );
}

export function isAuthorizedForPermission(input: {
  role: unknown;
  twoFactorEnabled: boolean;
  permission: Permission;
  sessionCreatedAt: Date;
  now: number;
  requireFreshSession?: boolean;
}): input is typeof input & { role: Role } {
  if (!isRole(input.role) || !hasPermission(input.role, input.permission)) {
    return false;
  }

  if (!isSessionWithinLimits(input)) {
    return false;
  }

  const requiresMfa = input.role === "super_admin" || input.role === "admin";
  return !requiresMfa || input.twoFactorEnabled;
}

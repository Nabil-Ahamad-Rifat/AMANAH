import {
  hasPermission,
  isRole,
  type Permission,
  type Role,
} from "./permissions";

const absoluteSessionLimitMs = 8 * 60 * 60 * 1000;
const freshSessionLimitMs = 5 * 60 * 1000;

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

  const createdAt = input.sessionCreatedAt.getTime();
  const age = input.now - createdAt;
  if (
    !Number.isFinite(createdAt) ||
    age < 0 ||
    age > absoluteSessionLimitMs ||
    (input.requireFreshSession === true && age > freshSessionLimitMs)
  ) {
    return false;
  }

  const requiresMfa = input.role === "super_admin" || input.role === "admin";
  return !requiresMfa || input.twoFactorEnabled;
}

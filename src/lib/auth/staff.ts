import "server-only";

import mongoose from "mongoose";
import { staffRoleSchema } from "@/lib/auth/permissions";

export {
  hasStaffPermission,
  rolesInvitedBy,
  staffPermissions,
  staffRoleSchema,
} from "@/lib/auth/permissions";
export type { StaffPermission, StaffRole } from "@/lib/auth/permissions";

const staffAccountSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, unique: true, index: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    role: {
      type: String,
      required: true,
      enum: staffRoleSchema.options,
    },
    status: {
      type: String,
      required: true,
      enum: ["active", "suspended"],
      default: "active",
    },
  },
  { collection: "staff_accounts", timestamps: true, strict: "throw" },
);

const staffInvitationSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, lowercase: true, trim: true },
    role: { type: String, required: true, enum: staffRoleSchema.options },
    tokenHash: { type: String, required: true, unique: true },
    invitedBy: { type: String, required: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    acceptedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null },
  },
  { collection: "staff_invitations", timestamps: true, strict: "throw" },
);

const bootstrapClaimSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    userId: { type: String, required: true },
  },
  { collection: "security_bootstrap_claims", timestamps: true, strict: "throw" },
);

const auditEventSchema = new mongoose.Schema(
  {
    actorUserId: { type: String, required: true },
    actorRole: { type: String, required: true },
    action: { type: String, required: true, maxlength: 100 },
    resourceType: { type: String, required: true, maxlength: 100 },
    resourceId: { type: String, required: true, maxlength: 160 },
    reason: { type: String, maxlength: 500 },
    requestId: { type: String, maxlength: 100 },
  },
  {
    collection: "admin_audit_events",
    timestamps: { createdAt: true, updatedAt: false },
    strict: "throw",
  },
);

export const StaffAccount =
  mongoose.models.StaffAccount ??
  mongoose.model("StaffAccount", staffAccountSchema);

export const StaffInvitation =
  mongoose.models.StaffInvitation ??
  mongoose.model("StaffInvitation", staffInvitationSchema);

export const AdminBootstrapClaim =
  mongoose.models.AdminBootstrapClaim ??
  mongoose.model("AdminBootstrapClaim", bootstrapClaimSchema);

export const AdminAuditEvent =
  mongoose.models.AdminAuditEvent ??
  mongoose.model("AdminAuditEvent", auditEventSchema);


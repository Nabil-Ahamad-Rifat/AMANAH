# Phase 2 Authentication and RBAC Foundation

## Authentication

Better Auth provides server-managed, database-backed sessions for the Next.js App Router. The implementation uses MongoDB through `@better-auth/mongo-adapter`, mounts routes under `/api/auth/[...all]`, and integrates with Server Components and Server Actions through the Next.js cookie plugin.

Passwords are hashed and verified with Argon2id using a 19 MiB memory cost, two passes, and one thread. Better Auth revokes sessions when a password is reset.

The session policy uses:

- Thirty-minute idle session lifetime with five-minute refresh checks
- Eight-hour absolute session lifetime, enforced by the server authorization helper
- Five-minute freshness window for sensitive operations
- HttpOnly, Secure in production, SameSite=Lax cookies
- Restricted Path `/`
- Server-side session validation

Privileged access is denied until a staff account has verified TOTP enabled. The two-factor plugin supports enrollment, verification, and backup codes, and locks an account for 15 minutes after five failed factor attempts. Privileged roles cannot be assigned until the target user has enabled MFA.

The public registration default role is `customer`, which has no staff permissions. The role field is not user-writable. The initial `super_admin` must be provisioned by a trusted operator after the account has enabled MFA; subsequent role assignment uses the protected role-management endpoint.

## Authorization

Permissions are represented as typed string constants in [src/lib/auth/permissions.ts](../../src/lib/auth/permissions.ts). The seven staff roles are mapped to explicit permission sets. Unknown roles, unauthenticated sessions, and missing permissions are denied.

Protected server code must call `authorize(permission)` before resource access or business rules. Authorization validates the session, role, MFA requirement for administrators, absolute session lifetime, permission, and—when requested—session freshness independently. Route and component checks are not substitutes for server-side authorization. `POST /api/admin/users/role` requires a fresh super-admin session, validates its input, checks target account/MFA conditions, and revokes target sessions after a role change. Production role changes use a MongoDB transaction; configure production MongoDB as a replica set or sharded cluster.

## Abuse controls

Better Auth rate limits are stored in the shared MongoDB database, so application instances share atomic counters. Authentication endpoints use stricter per-IP limits; MFA failures also use Better Auth's account-level lockout. Deployments must ensure the trusted edge overwrites the client-IP forwarding header and blocks direct public access to the application origin.

Password reset tokens are single-use, expire after 15 minutes, and successful resets revoke active sessions. SMTP settings are mandatory in production. Reset emails contain only the reset URL and generic instructions. Audit events record account IDs and event types only; they never include passwords, OTPs, reset URLs/tokens, or session tokens.

## Phase 2 verification record

- Better Auth and MongoDB dependencies are installed.
- The auth route is compiled as a dynamic Next.js route.
- Strict TypeScript checking passes.
- Unit tests cover every role-permission mapping and environment mail configuration.
- Unit tests cover exact session boundaries, login lockout windows, and role-change policy constraints.
- Route tests cover authorization, strict role-change input, constraint responses, and audit events.
- Production build succeeds with a complete production-shaped environment.

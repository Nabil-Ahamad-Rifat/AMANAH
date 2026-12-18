# E-Commerce Platform

Secure modular-monolith e-commerce application for Bangladesh, built with Next.js App Router, TypeScript, MongoDB, and Mongoose.

## Requirements

- Node.js 20.9 or later
- npm
- MongoDB instance for readiness checks and database-backed features

## Local setup

1. Install dependencies:

   ```powershell
   npm install
   ```

2. Copy `.env.example` to `.env.local`. The example targets a local development database. Use separate Atlas projects and least-privilege application users for development, test, and production. Set `APP_ENVIRONMENT` and its matching `MONGODB_DATABASE` (`ecommerce_development`, `ecommerce_test`, or `ecommerce_production`), and configure each environment's `MONGODB_URI` in its secret store; never share credentials across environments. Remote MongoDB connections must use TLS.

3. Start the development server:

   ```powershell
   npm run dev
   ```

4. Open `http://localhost:3000`.

The liveness endpoint is `GET /api/health/live`. The readiness endpoint is `GET /api/health/ready` and requires a reachable MongoDB instance.

Authentication is mounted at `/api/auth/[...all]` through Better Auth and uses MongoDB-backed sessions and rate limits. Password reset email requires SMTP configuration (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_FROM`); production startup validates that all are set. Staff authorization is defined by explicit permissions and roles in `src/lib/auth/permissions.ts`; protected server code must call `authorize(...)` and independently validate resources and inputs. Passwords use Argon2id, privileged-role access requires verified TOTP MFA, and sessions use secure HttpOnly cookies with a 30-minute idle timeout and an eight-hour absolute limit. Role changes are available to fresh, MFA-protected super-admin sessions through `POST /api/admin/users/role` and revoke the target's active sessions.

The catalog API exposes active products at `GET /api/products`, product detail at `GET /api/products/[slug]`, categories at `GET /api/categories`, and public active variants at `GET /api/products/[slug]/variants`. Product, variant, category, and image management routes under `/api/admin` require the corresponding product permission; variants support creation, listing, and allowlisted updates/archival under `/api/admin/products/[id]/variants`. Product/variant prices are integer BDT poisha. Image uploads accept JPEG, PNG, or WebP up to 900 KB, process/re-encode to bounded WebP, and require Cloudinary credentials (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`); production requires all three. The trusted edge must overwrite `X-Forwarded-For` for distributed catalog-search rate limits.

Inventory is tracked per product variant and location. Staff inventory APIs are under `/api/admin/inventory`; stock mutations use an `Idempotency-Key`, a reason, and the relevant `inventory.receive` or `inventory.adjust` permission. Balances and append-only movements are transactionally updated. Bootstrap the empty `MAIN` / `Main Warehouse` location with `npm run inventory:bootstrap-default-location`; add verified physical stock separately through the audited opening-balance operation. Reservations expire after 15 minutes (maximum 20 lines and 1,000 units per line). Schedule `POST /api/internal/inventory/expire` with a trusted job runner and a Bearer token configured as `INVENTORY_CRON_SECRET` (required in production). Inventory transactions require a replica-set-capable MongoDB deployment.

Phase 6 server-authoritative cart APIs are mounted under `/api/cart`, including item mutations, refresh, coupon attachment, and delivery quotes. Coupon and delivery-zone administration is under `/api/admin/coupons` and `/api/admin/delivery-zones`; public delivery metadata is available at `/api/delivery-zones`. Cart mutations reject submitted prices, discounts, stock, and delivery charges. Coupon redemption and stock reservation belong to the later checkout transaction phase.

Phase 7 checkout is available at `POST /api/checkout` with an opaque cart cookie and `Idempotency-Key` header. Checkout validates CAPTCHA before opening a replica-set MongoDB transaction and writes the order, contact, reservation, coupon redemption, idempotency result, and outbox event together. Staff order queues and state transitions are under `/api/admin/orders`. Production configuration requires `ORDER_IDEMPOTENCY_SECRET` and `TURNSTILE_SECRET_KEY`.

Phase 8 provides guest checkout at `/checkout` and individual order tracking at `/tracking`. Tracking exchanges a public reference plus token for a short-lived HttpOnly restricted session; public tracking returns only status, milestones, delivery district/area, and a masked name. Staff possible-contact matching is under `GET /api/admin/orders/search` and requires `order.read`; tracking-token revocation is under `/api/admin/orders/[id]/tracking/revoke`. Configure `NEXT_PUBLIC_TURNSTILE_SITE_KEY` for the browser widget and `TURNSTILE_SECRET_KEY` for server verification.

Phase 9 storefront routes are available at `/`, `/categories`, `/categories/[slug]`, `/products`, `/products/[slug]`, `/cart`, `/checkout`, and `/tracking`. Public storefront pages use Server Components by default, cursor-paginated catalog data, responsive images, dynamic metadata, JSON-LD, canonical URLs, `/robots.txt`, and `/sitemap.xml`. Cart, checkout, confirmation, and tracking responses remain private and not public-cached.

To run inventory concurrency/rollback integration tests, set `INVENTORY_INTEGRATION_MONGODB_URI` to a disposable replica-set URI; the tests use only the `ecommerce_test` database and clean up records created with unique test IDs.

The storefront uses a per-request nonce-based Content Security Policy. This requires dynamic HTML rendering; public pages should only become cacheable through explicit, reviewed cache policies. Responses are `private, no-store` by default.

Production traffic must be HTTPS-only. The app redirects HTTP requests to the configured HTTPS `APP_ORIGIN`; the trusted deployment edge must overwrite `X-Forwarded-Proto` and prevent direct public access to the origin. Set `APP_ORIGIN` to the verified HTTPS origin. Set `HSTS_ENABLED=true` for the production build only after confirming HTTPS and all subdomains support it; HSTS is rejected for a non-HTTPS origin.

The GitHub Actions workflow runs formatting, lint, type-checking, tests, build, and Gitleaks secret scanning. Organization-owned repositories may need a Gitleaks license secret as described by the action documentation.

## Quality checks

```powershell
npm run format:check
npm run typecheck
npm run lint
npm test
npm run build
```

Never put production credentials in `.env.example` or commit them to source control. See [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md) for the phased architecture, security, database, and release plan.

# AMANAH

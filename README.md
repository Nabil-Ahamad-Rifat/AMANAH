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
3. Configure `INITIAL_ADMIN_EMAIL` to the owner's email and provide SMTP settings. Generate a unique `BETTER_AUTH_SECRET` (at least 32 characters) for persistent sessions. The first verified login from that exact email can claim the one-time initial administrator setup. Do not commit any of these values.

4. Start the development server:

   ```powershell
   npm run dev
   ```

5. Open `http://localhost:3000`.

Staff and customer sign in at `/auth/sign-in`; every new sign-in requires a short-lived email code. Staff accounts require an invitation or the one-time initial-admin setup, and protected routes check staff permissions on the server. Product management is available at `/dashboard/products`; archiving preserves order history. Customer accounts use `/customer/dashboard`.

Email login and staff invitations require a working SMTP service. Courier operations remain unavailable until a provider is selected and its credentials are configured; never place provider credentials in client-side settings or commit them to source control.

The liveness endpoint is `GET /api/health/live`. The readiness endpoint is `GET /api/health/ready` and requires a reachable MongoDB instance.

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

# Phase 1 Security and Runtime Foundation

## Architecture and trust boundaries

The application is a Next.js modular monolith. Browsers and third-party callers are untrusted. They reach the application through the deployment edge and Next.js; only server-side modules may access MongoDB. Client input must be parsed by explicit schemas before use by application services or database queries. MongoDB credentials and all other secrets are runtime configuration and must never be embedded in client bundles, logs, or source control.

```text
Browser / API caller
        |
        v
HTTPS deployment edge
        |
        v
Next.js Proxy and App Router
        |
        v
Server-only application modules
        |
        v
MongoDB Atlas (environment-specific project/database/user)
```

The deployment edge must terminate TLS, overwrite forwarded protocol headers, and prevent direct public access to the application origin. The application redirects HTTP requests to the configured HTTPS `APP_ORIGIN` and trusts forwarded protocol headers only when they are overwritten by that edge.

## Environment and database isolation

- Use separate Atlas projects for development, test, and production where practical; at minimum use distinct databases and credentials per environment.
- Set `APP_ENVIRONMENT` to `development`, `test`, or `production`; `MONGODB_DATABASE` must match its `ecommerce_<environment>` name. The connection helper passes this database name explicitly, and runtime validation rejects a mismatch with `NODE_ENV`.
- Create a dedicated runtime database user per environment with only the collection/database privileges the application needs. Never use Atlas project-owner or database-administrator credentials at runtime.
- Keep migration, backup, and operator credentials separate from runtime credentials. Do not configure unused credential classes in the app.
- Restrict Atlas network access to deployment egress addresses or a private network. Require TLS for remote connections.
- Configure `MONGODB_URI` independently in each environment's secret store. The checked-in `.env.example` is only a local, credential-free development example.
- Remote MongoDB URIs must enable TLS; plaintext connections are accepted only for loopback development.
- Confirm the selected Atlas cluster's topology and transaction support before implementing workflows that rely on multi-document transactions.
- Build-time settings must not contain database credentials. Production runtime secrets must be set in the hosting platform's runtime configuration.

Database provisioning and connection verification are outstanding until the Atlas environments, users, network access, and TLS settings are actually created and tested.

## Security controls and protected assets

| Asset or risk                                     | Baseline controls                                                                                                                                                          | Remaining verification                                                                              |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Database credentials and session/tracking secrets | Runtime-only environment variables; environment schema validation; safe logs omit values; `.env*` ignored except `.env.example`; Gitleaks CI scan                          | Confirm repository history and deployment secret stores after GitHub repository creation            |
| Customer contact, address, and order data         | Server-only database access; no raw request or database error logging; access and retention rules are defined in the implementation plan                                   | Implement authorization, minimization, deletion, and retention enforcement in their relevant phases |
| Malicious or malformed client input               | Zod at configuration boundaries; future request schemas must validate type, length, format, and allowed fields; database filters must be constructed from validated fields | Request validation and database query protections are implemented with each feature                 |
| Script injection and clickjacking                 | Per-request nonce-based enforcing CSP; `frame-ancestors 'none'`; `X-Frame-Options: DENY`; `X-Content-Type-Options: nosniff`                                                | Browser verification is still required when the production origin and deployed host are available   |
| Cross-environment data exposure                   | Separate environment-specific database URIs and Atlas users; secrets are runtime-only                                                                                      | Provision and verify development, test, and production Atlas boundaries                             |
| Availability and resource exhaustion              | Bounded MongoDB connection pool and connection timeouts; health/readiness endpoints; responses default to `private, no-store`                                              | Capacity limits, distributed rate limits, queues, and load tests are later-phase work               |
| Supply-chain or committed-secret exposure         | GitHub Actions quality checks and Gitleaks history scan                                                                                                                    | Enable the workflow in the actual GitHub repository and resolve all findings                        |

## Sensitive-data handling

Never log passwords, tokens, database URIs, authorization headers, full customer payloads, or provider credentials. Log stable event names, request IDs, and safe classifications only. Public order tracking must use the per-order secret token described by the plan; contact information alone is not authorization. Follow the plan's stated retention periods for order contact data, subject to the pending legal/accounting review.

## Content Security Policy and caching

`src/proxy.ts` generates a cryptographically random nonce for each page request, forwards the CSP to Next.js for script/style nonce injection, and returns an enforcing `Content-Security-Policy`. Production policy does not allow `unsafe-inline` or `unsafe-eval`. The policy is intentionally same-origin; add third-party sources only for a documented integration and test.

Nonce CSP requires request-time HTML rendering. Static prerendering and partial prerendering are therefore disabled for now. Responses default to `private, no-store`; any future public cache behavior must be explicitly designed and tested for the relevant route and data.

## Recovery and incident response decisions

- **RPO:** Not decided; owner approval required.
- **RTO:** Not decided; owner approval required.
- **Incident response owner:** Not assigned.
- **Production HTTPS origin:** Not provided.

The response process is documented in [incident-response.md](../operations/incident-response.md). Do not treat this as production-ready until an owner and escalation path are assigned, measurable RPO/RTO targets are approved, TLS and HTTP redirection are verified at the deployment edge, and HSTS is enabled only after HTTPS and all covered subdomains have been verified.

## Phase 1 verification record

The local application build, strict TypeScript check, lint, formatting check, and unit tests are run in CI. Readiness returns `503` until an environment-specific MongoDB instance is configured and reachable; this is intentional fail-closed behavior, not a passed database verification.

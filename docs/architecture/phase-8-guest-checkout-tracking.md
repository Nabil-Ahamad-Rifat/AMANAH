# Phase 8: Guest Checkout and Customer Order Access

## Status

Implementation complete. Automated verification passes; live browser,
distributed MongoDB rate-limit, and Turnstile checks remain external until a
reachable environment is configured.

Phase 7 provides the server-authoritative checkout transaction, order records,
idempotency, tracking-token hash storage, state transitions, and COD lifecycle.
Phase 8 adds the customer-facing checkout and individual-order tracking
experience, plus privacy and abuse controls around it.

## Scope

- Guest checkout page and server-backed checkout form.
- Bangladesh phone and Gmail validation with syntax-only disclosure.
- CAPTCHA and distributed checkout/rate-limit enforcement.
- Restricted tracking session or bounded tracking-token exchange.
- Public order milestone and masked customer data DTO.
- Referrer, cache, CSP, analytics, and secret-handling protections.
- Staff possible-contact-history review and audit boundary.
- Token loss, revocation, and support workflow documentation.

No customer account registration, phone ownership verification, email ownership
verification, or sequential public order enumeration is in scope.

## Checkout form contract

The existing `checkoutSchema` is the API contract. The customer page must:

- collect full name, phone, Gmail address, district, delivery area, address,
  optional note, and COD confirmation
- accept only `01[3-9]\d{8}` for Bangladesh mobile syntax
- show normalization as `+8801[3-9]\d{8}` without claiming ownership
- require an exact Gmail-domain email format
- load delivery zones from the server
- show server-calculated cart totals and delivery quote
- submit `Idempotency-Key` through the browser or server session
- never submit price, discount, stock, or delivery amount fields
- render CAPTCHA challenge before submission
- receive and display the public reference and tracking token only once after
  successful order creation

The confirmation page must not receive the tracking token in query strings,
third-party analytics, links, or referrer URLs.

## CAPTCHA and abuse controls

Complete CAPTCHA verification before opening the MongoDB transaction.

The initial implementation uses Turnstile. Production configuration requires
`TURNSTILE_SECRET_KEY`; `TURNSTILE_VERIFY_URL` may override the provider URL
only when reviewed and allowlisted.

Add bounded controls for:

- checkout requests per IP
- checkout requests per normalized phone
- checkout requests per normalized email
- checkout confirmation replay
- request body size
- CAPTCHA token replay
- tracking-token attempts per IP
- tracking-token attempts per order reference

Distributed controls should use a bounded Redis-backed implementation once
the deployment has Redis. Initial local behavior must fail closed in production
for required abuse limits rather than silently becoming unlimited.

## Tracking contract

Tracking requires:

- public order reference
- separate high-entropy tracking token
- token hash lookup in `orderTracking`
- no public enumeration or unbounded lookup
- short-lived restricted tracking session where practical

Public tracking responses expose only:

- fulfillment state
- public milestones
- expected delivery context
- masked customer name and masked district/area

Public tracking responses must not expose:

- raw phone or email
- full address
- order contact ID
- inventory quantity or reservation IDs
- coupon, admin data, or internal order ID
- raw tracking token

Do not treat the public reference as authorization. The tracking token grants
access only to the matching order.

## Tracking API

The intended API shape is:

- `POST /api/tracking/session` exchanges reference plus token for a short-lived
  restricted cookie/session
- `GET /api/tracking/order` returns the public tracking DTO for that session
- `POST /api/admin/orders/[id]/tracking/revoke` revokes or rotates a token,
  guarded by order update permission and audit logging

Exact route names may be adjusted only while preserving the secret boundary,
rate limit, DTO minimization, and no-enumeration behavior.

## Data privacy

Keep `orderContacts` restricted:

- staff order-detail access requires `order.read`
- customer-support masking remains the default
- possible phone/email lookup results require `order.read` and audit
- no public history endpoint accepts phone or email alone
- contact matches are decision support, never public authentication
- full address and phone are omitted from logs and public responses
- tracking and confirmation cache headers remain `private, no-store`

Staff history lookup uses keyed HMAC values only. Raw lookup input must not
appear in logs, analytics, or queue payloads.

## Token lifecycle

- token is 256-bit random base64url text
- only SHA-256 token hash is stored
- confirmation page is the only page that shows the token
- token is included in the API confirmation response once
- token is not stored in local analytics or application telemetry
- tracking cookie is short-lived and restricted to `/api/tracking`
- order reference and token are invalid for a public combined history query
- loss requires manual support, and support disclosure cannot rely on
  phone/email alone
- revocation/rotation is protected and audited

## Page and response protections

- dynamic rendering only where needed
- restrictive CSP with nonce
- `Referrer-Policy: no-referrer`
- no third-party scripts on confirmation and tracking pages
- no tracking token in URL, canonical URL, OpenGraph, or rendered links
- private/no-store for checkout and tracking responses
- no persistent customer data in browser storage
- confirmation data is not cached or re-rendered through public routes

## Implementation sequence

1. **Checkout UI contracts**
   - Add a strict checkout form model and field-level error mapping.
   - Use server DTOs for cart, zones, delivery quote, and order confirmation.
   - Never bind submitted prices or delivery amounts.
2. **Validation and CAPTCHA**
   - Normalize 11-digit Bangladesh mobile syntax.
   - Validate Gmail domain and COD confirmation.
   - Verify Turnstile before calling checkout API.
   - Add checkout abuse controls and bounded retry behavior.
3. **Tracking session exchange**
   - Add reference/token exchange.
   - Store only a hash, return a short-lived restricted session.
   - Return a minimal public order DTO.
4. **Privacy and staff history**
   - Mask customer details in staff views.
   - Add HMAC-based possible-match lookup.
   - Audit all lookup and full-contact access.
5. **Token lifecycle**
   - Implement revocation/rotation.
   - Provide manual support instructions.
   - Verify no token leakage into logs or referrers.
6. **Browser and cache hardening**
   - Apply no-referrer, no-store, CSP, and restricted cookies.
   - Remove third-party scripts from sensitive pages.
7. **End-to-end verification**
   - Browser, API, privacy, rate-limit, tracking, and replay tests.
   - Production-shaped build and live CAPTCHA/tracking checks.

## Test plan

- Checkout schema tests for phone, Gmail, unknown fields, COD confirmation,
  and mass-assignment fields.
- Route tests for unauthenticated/forbidden tracking, invalid reference,
  wrong token, revoked token, replay, and enumeration.
- CAPTCHA tests for provider success, malformed response, timeout, and replay.
- Rate-limit tests for IP/phone/email/tracking limits.
- Privacy tests for raw PII absence in public DTOs, logs, cache keys, and
  analytics payloads.
- Browser tests for confirmation display once, no token in URL/referrer,
  no account registration requirement, and tracking session expiry.
- Concurrent checkout tests for idempotency and final stock.
- Live tracking test that one token cannot retrieve a second order.

## Acceptance criteria

- Guest checkout completes without account registration.
- 11-digit Bangladesh mobile syntax is normalized and no ownership claim is made.
- Gmail email syntax requires the exact `gmail.com` domain.
- CAPTCHA and distributed abuse controls are enforced server-side.
- The public tracking token does not expose any other order.
- Public tracking DTO contains no address, full phone, email, or internal ID.
- The public order reference is not treated as a secret.
- Tracking attempts are bounded and audited where sensitive.
- The tracking token is shown once and never logged or used in a public URL.
- Lost-token support cannot disclose order details from contact matching alone.
- Staff contact/history access is permissioned and audited.
- Checkout/tracking responses are private, no-store, and token-safe.

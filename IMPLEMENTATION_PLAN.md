# E-Commerce Platform: Development Implementation Plan

**Version:** 1.1
**Framework:** Next.js App Router
**Language:** TypeScript
**Architecture:** Secure Modular Monolith
**Database:** MongoDB Atlas with Mongoose
**Cache and Distributed Controls:** Redis
**Market:** Bangladesh
**Deployment:** Vercel or compatible infrastructure
**Checkout:** Guest-first COD checkout

This document converts the system design into a sequenced implementation plan. Build only the scope listed for each phase. Do not begin a later phase until its prerequisites and acceptance criteria pass. This revision adds a reviewed MongoDB data model, injection-resistant validation boundaries, data lifecycle and migration requirements, and measurable heavy-load verification gates.

### Initial sizing assumptions

- Catalog: plan for up to 500 products in the first year; determine variant count from actual product requirements.
- Inventory: support 3–5 stock locations, with balances and reservations isolated by location.
- Peak checkout rate: currently unknown; establish and test a numerical capacity target before production release.
- Customer history: staff may search prior orders by normalized contact details for order review; customer access to an individual order uses that order's secret tracking token. Contact matching alone is not proof of identity. Retain normal-order contact/history data for one year after order closure; retain returned or rejected-order details for five years after the return/rejection is closed, subject to applicable legal/accounting retention requirements.

---

## 1. Product Scope

### Core MVP

- Public storefront
- Category and product browsing
- Product variants
- Inventory management
- Shopping cart
- Guest checkout
- Cash on Delivery
- Order confirmation
- Secure order tracking
- Per-order secret-token tracking
- Administrator dashboard
- Administrator authentication and MFA
- Role-based access control
- Order status management
- Courier status import
- Return and refund workflows
- Basic sales and inventory reports
- Audit logs

### Deferred After MVP

- Online payment gateway
- Customer loyalty program
- Affiliate system
- Advanced fraud engine
- Dedicated search service
- Personalized recommendations
- Microservices
- Database sharding
- Advanced machine learning analytics

---

## 2. Engineering Decisions

Use these decisions unless a later requirement requires a documented change:

| Area | Decision |
|---|---|
| Architecture | Modular monolith |
| Rendering | Server Components by default |
| Mutations | Server Actions and protected Route Handlers |
| Validation | Zod plus TypeScript |
| Authentication | Established managed auth or well-reviewed server-managed sessions |
| Authorization | RBAC plus resource-level permission checks |
| Database | MongoDB Atlas |
| ODM | Mongoose |
| Cache | Redis plus Next.js cache policies |
| Background jobs | Managed Redis-backed queue or managed queue |
| Images | Cloudinary or another isolated managed image service |
| Monitoring | Sentry, structured logs and infrastructure metrics |
| Testing | Vitest, Playwright and k6 |
| Security baseline | OWASP ASVS 5.0.0 Level 2 plus risk-based controls |

### Identity Model

The platform will have separate identity paths:

- **Administrator:** Password and MFA, server-managed session, RBAC
- **Customer contact profile:** Operational order/contact history; phone/email are not verified identities unless a separate verification step is completed
- **Guest customer:** No account, checkout with name, required Bangladesh mobile number, required Gmail address and delivery address

Guest order access must use an unpredictable public order reference and its cryptographically secure per-order tracking token. Never expose sequential MongoDB IDs or allow public order enumeration.
For this plan, checkout does not require phone OTP. An unverified phone number or email supplied in a checkout request is contact data, not proof of identity or authorization to view prior orders.

---

## 3. Repository Structure

Create the following initial structure:

```text
ecommerce-platform/
  src/
    app/
      (store)/
      (auth)/
      admin/
      api/
    components/
      ui/
      store/
      admin/
      shared/
    modules/
      auth/
      users/
      customers/
      products/
      categories/
      inventory/
      cart/
      orders/
      payments/
      deliveries/
      returns/
      coupons/
      reports/
    lib/
      server/
        auth/
        db/
        cache/
        security/
        rate-limit/
        logging/
        storage/
        queue/
    types/
    validations/
    config/
  scripts/
  tests/
    unit/
    integration/
    e2e/
    security/
    load/
  docs/
    architecture/
    security/
    database/
    api/
    operations/
  .env.example
  package.json
  README.md
```

Each module should follow an independent server-first pattern:

```text
<module>.schema.ts
<module>.validation.ts
<module>.repository.ts
<module>.service.ts
<module>.actions.ts
<module>.dto.ts
<module>.types.ts
```

---

## 4. Phase-by-Phase Git Workflow

Implement and integrate one phase at a time. Do not mix work from a later phase into the current phase branch.

1. Start each phase from an up-to-date `main` branch.
2. Create a new branch for that phase, using `phase-<number>-<short-name>` (for example, `phase-01-project-security-foundation`).
3. Implement only that phase's scope. At the end of **every numbered step** in the phase, run the relevant checks and create a separate commit on the phase branch. Use a message that identifies the phase and completed step. Keep the relevant plan entries current; record deferred items, blockers, and verification results.
4. After the final step, run the phase's required tests and quality checks, verify every acceptance criterion, and update the plan to reflect the actual result. Do not mark an unmet criterion complete; distinguish code-complete work from external provisioning or operational blockers.
5. Push the phase branch and open a pull request targeting `main`. Review the changes, resolve feedback, and merge the phase branch into `main` only after the entire phase and its checks pass. Each phase gets its own branch and is merged to `main` at phase end; do not merge step-by-step or carry the branch into the next phase.
6. Update the local `main` from the merged branch before creating the next phase branch. Repeat this workflow for every phase.

`main` is the integration branch; do not do phase implementation directly on `main`. A phase is complete only when its acceptance criteria are met or any explicitly external blocker has a documented owner and resolution path. Merging code does not by itself satisfy external operational requirements.

---

## Phase 1: Project and Security Foundation

### Step 1: Initialize the application

- Create Next.js with TypeScript and App Router.
- Enable strict TypeScript.
- Enable ESLint, Prettier and relevant import boundaries.
- Configure test runners.
- Add environment schema validation.
- Add an `.env.example` containing variable names only.
- Do not commit secrets.

### Step 2: Configure shared application infrastructure

- Add MongoDB connection management.
- Reuse a single MongoDB client/connection pool per warm application process; configure bounded pool sizes, server selection timeout, socket timeout and request deadline.
- Confirm the selected Atlas deployment supports transactions before relying on multi-document atomic workflows.
- Add Redis only when the first distributed feature is implemented.
- Configure structured logging.
- Configure request correlation IDs.
- Configure centralized safe error handling.
- Create health and readiness endpoints.

### Step 3: Define database and environment boundaries

- Separate development, test and production databases.
- Use dedicated MongoDB application users.
- Apply least-privilege database roles.
- Separate runtime, migration, backup and operator credentials; runtime services must not have database-administration privileges.
- Restrict MongoDB network access.
- Require TLS.
- Separate build-time and runtime environment variables.
- Add secret scanning to CI.

### Step 4: Establish security headers

- Add HTTPS enforcement.
- Configure HSTS after HTTPS verification.
- Configure CSP with a nonce or tested Next.js-compatible strategy.
- Add `X-Content-Type-Options: nosniff`.
- Configure Referrer Policy.
- Configure Permissions Policy.
- Configure CSP `frame-ancestors`.
- Configure strict Cache-Control defaults.

### Step 5: Document threats and architecture

- Record protected assets.
- Record attacker types and attack surfaces.
- Maintain a threat register.
- Document trust boundaries.
- Define sensitive data handling.
- Document RPO and RTO.
- Create an incident response owner and process.

### Phase 1 acceptance criteria

- Application builds and passes strict type checking.
- Environment variables are validated.
- Database connection is isolated by environment.
- Security headers are present on test responses.
- Secrets are absent from source control.
- Structured logs and request IDs are available.
- Threat and architecture documents exist.

---

## Phase 2: Authentication and RBAC

### Step 1: Choose the authentication implementation

Prefer an established authentication solution that provides:

- Server-managed sessions
- MFA
- Secure password reset
- Session revocation
- Login and security audit events
- CSRF integration

If a custom solution is used, require separate security review before release.

### Step 2: Implement administrator accounts

- Hash passwords with Argon2id.
- Implement distributed login throttling.
- Add account lockout or progressive challenge rules.
- Require MFA for privileged roles.
- Support secure password reset.
- Do not store passwords or OTP codes as plain text.
- Never store sessions or access tokens in localStorage.

### Step 3: Implement sessions

Use cookies with:

- `HttpOnly`
- `Secure`
- `SameSite=Lax` or `Strict`
- Appropriate Path
- Restricted Domain

Implement:

- Cryptographically secure session identifiers
- Server-side session validation
- Idle timeout
- Absolute timeout
- Session rotation after login
- Session rotation after privilege changes
- Revocation on logout
- Revocation after password or role changes
- Reauthentication for sensitive operations

### Step 4: Implement explicit permissions

Create these permission groups:

```text
product.create
product.read
product.update
product.delete

inventory.read
inventory.receive
inventory.adjust
inventory.audit

order.read
order.confirm
order.cancel
order.update_status
order.refund

return.read
return.approve
return.reject

report.sales.read
report.finance.read

admin.users.manage
admin.roles.manage
admin.audit.read
```

Roles can combine permissions:

- Super Admin
- Admin
- Product Manager
- Inventory Manager
- Order Manager
- Customer Support
- Accountant

### Step 5: Apply authorization everywhere

Every protected Server Action and Route Handler must independently:

1. Authenticate
2. Verify permission
3. Validate input
4. Verify resource access
5. Apply business rules
6. Write audit logs
7. Return a minimal response

Frontend route protection is convenience, not authorization.

### Step 6: Add abuse controls

- Distributed login rate limits
- Password-reset limits
- MFA attempt limits
- Account and IP-based controls
- Suspicious login alerts
- Trusted-device controls if required

### Phase 2 acceptance criteria

- MFA is required for privileged roles.
- Session rotation and revocation pass tests.
- Every permission can be tested independently.
- Server-side authorization blocks direct requests.
- Login abuse and account takeover scenarios are blocked or challenged.
- Security events are written to audit logs.

---

## Phase 3: Shared Validation and Data Access

### Step 1: Create server-only boundaries

- Add `server-only` guards to privileged modules.
- Keep database credentials and repositories on the server.
- Never pass complete Mongoose documents to Client Components.
- Return DTOs containing only required fields.

### Step 2: Implement validation standards

For every input:

- Use strict Zod schemas (`.strict()` for request objects).
- Reject unexpected fields.
- Trim and normalize text.
- Limit string lengths.
- Validate numeric bounds.
- Validate enums and IDs.
- Normalize phone numbers.
- Validate search, sort and pagination parameters.
- Apply server-side validation even if browser validation exists.
- Parse URL parameters with duplicate-key rejection and an overall URL length limit.
- Validate uploaded files by size, decoded dimensions, declared type and file signature.
- Use discriminated unions for operation-specific input instead of one permissive schema.
- Reject non-finite numbers, unsafe integers and invalid date/time formats.

No validator can meaningfully guarantee that arbitrary text is never "code-like" in every context. The security requirement is that user input is never interpreted or executed, fields that do not support executable content reject it, and allowed text is safely rendered in context. Product descriptions and customer notes should be plain text by default. If rich text is later required, sanitize it with a maintained allowlist sanitizer and render it only in the intended HTML context.

### Step 3: Define injection-resistant input and query boundaries

- Map validated input into new, explicit DTOs; never pass request bodies, query objects or Mongoose documents directly into database operations.
- Construct MongoDB filters and updates from fixed server-owned fields and operators.
- Reject keys beginning with `$`, keys containing `.`, unexpected nested objects and prototype-related keys where object-shaped input is accepted; validate values separately so ordinary text is not rejected merely for containing punctuation.
- Never use `$where`, `eval`, `Function`, user-built aggregation pipelines or user-controlled MongoDB operators.
- Do not build regular expressions from raw search input. Prefer text or Atlas Search; if a bounded regex is unavoidable, escape metacharacters, cap length and test worst-case behavior.
- Validate ObjectId syntax before lookup and return uniform not-found/unauthorized behavior where appropriate.
- Use context-specific output encoding. Do not treat input validation as a substitute for HTML, URL, JavaScript or attribute encoding.
- Keep secrets, executable templates and database query fragments out of user-editable configuration.
- Configure and test the selected Mongoose version's strict schema/query behavior as defense in depth; never rely on ODM defaults as the only injection control.

### Step 4: Implement data access conventions

Repositories must:

- Use explicit projections.
- Use allowlisted sort fields.
- Use bounded pagination.
- Use controlled query operators.
- Never accept raw MongoDB operators from clients.
- Never execute user-controlled `$where`.
- Avoid unbounded reads.
- Avoid N+1 population queries.
- Set operation timeouts and use cancellation where supported.
- Use lean/read-only results for read paths where practical.
- Keep repository APIs domain-specific; do not expose generic `find(filter)` or `update(id, body)` methods to request handlers.
- Use deterministic cursor pagination for large or changing datasets.

### Step 5: Design and document the MongoDB data model

Before feature schemas are implemented, create an ER-style collection map and document each collection's ownership, indexes, retention and access pattern. Start with these collections:

| Collection | Purpose and modeling rule |
|---|---|
| `admins` | Administrator identity and role references; never embed sessions or secrets in public-facing records |
| `order_contacts` | One protected PII record per order, separate from financial/order snapshots so contact data can be anonymized on its retention schedule |
| `products` | Public catalog data; bounded images and variant references only |
| `product_variants` | Independently managed SKU, attributes, price overrides and active state; stock is stored separately |
| `categories` | Category hierarchy; validate parent changes and prevent cycles |
| `inventory_locations` | Stable warehouse/store identifiers and active status |
| `inventory_balances` | One authoritative balance per SKU/variant and location |
| `inventory_movements` | Append-only stock ledger; no unbounded movement arrays on a product |
| `stock_reservations` | One document per reservation line, grouped by a reservation ID, with expiry and state |
| `carts` | Optional server-side cart state; bounded line count and expiry |
| `orders` | Product/price snapshots and current order/payment/fulfillment states; references the separately protected contact record |
| `order_access_tokens` | One per-order tracking-token hash, expiry and revocation state; never store the raw token |
| `order_events` | Append-only order lifecycle history when event volume is unbounded |
| `payment_attempts` | Provider/collection attempts and reconciliation state; no raw card data |
| `idempotency_records` | Scoped request key, request fingerprint, outcome and expiry |
| `coupons` | Coupon rules and counters with bounded definitions |
| `coupon_redemptions` | One record per redemption for audit and concurrency control |
| `returns` | Return request and state; reference order lines rather than expanding order arrays |
| `audit_events` | Append-only application audit records with restricted access |
| `webhook_inbox` | Verified provider event IDs and processing state for idempotent processing |
| `outbox_events` | Transactional events to publish to queues after commit; contain IDs and minimal event data, never duplicate customer PII |

Use references for independently changing or high-cardinality data. Embed only bounded data that is read and written with its parent. Embed immutable order line snapshots (SKU, product name, variant description, unit price, quantity, discount and tax/delivery allocation) so historical orders remain correct. Do not embed unbounded arrays such as all inventory movements, customer orders, audit events or webhook history.

Order data and inventory are separate domains: an order's fulfillment state, payment state and return state must not be collapsed into one status. Store customer name, address, phone, email, phone/email lookup HMACs, retention class, `retentionUntil` and order timestamp in `order_contacts`, keyed by order ID; encrypt and restrict access at rest/in transit. Keep financial and product snapshots in `orders` so contact data can be removed without damaging order records. Store only a hash of the per-order tracking token in `order_access_tokens`. Document whether application-level field encryption is required and how it affects search, support workflows and key rotation.

For every collection document:

- Authoritative fields and derived fields
- Required and optional fields
- Uniqueness and idempotency rules
- Read/write patterns and expected document growth
- Data classification and access roles
- Retention, archival and deletion/anonymization policy
- Schema version and migration path

Implement an idempotent retention job that classifies a closed ordinary order for one-year contact-data retention and a returned or rejected order for five-year retention. At expiry, remove/anonymize contact fields and lookup HMACs, revoke that order's tracking token, record a privacy-deletion audit event without copying deleted PII, and preserve only non-personal order/financial records needed under a separately reviewed retention policy. Do not silently extend retention without a documented business/legal basis.

Use the order's terminal closure timestamp as the retention start; when an order is returned or rejected, apply the five-year class from the return/rejection closure. Validate this schedule against applicable legal/accounting requirements before launch.

### Step 6: Design indexes from query patterns

- List the expected query patterns and their sort order before creating indexes.
- Design compound indexes for actual equality, range and sort combinations; verify with `explain("executionStats")`.
- Add unique indexes for canonical product slug, SKU/variant SKU, public order reference, scoped idempotency key and provider event ID.
- Document initial query-driven index candidates, then verify them against real query plans: `(status, createdAt, _id)` for product listing; `(categoryId, status, createdAt, _id)` for category listing; unique public order reference; unique `order_contacts.orderId`; `(phoneLookupHmac, createdAt)` and `(emailLookupHmac, createdAt)` for staff order history; unique `order_access_tokens.orderId` and token-hash lookup; `(fulfillmentState, createdAt, _id)` for order queues; unique `(variantId, locationId)` for balances; `(state, expiresAt)` for reservations; `(state, createdAt)` for outbox work; and unique `(provider, eventId)` for webhook deduplication.
- Add query-driven indexes for product variant lookup, active coupon code lookup and order event history; document each query's filter and sort rather than adding indexes speculatively.
- Index `order_contacts` phone/email lookup only in a privacy-conscious form (for example keyed HMAC lookup values), not by exposing raw contact values in logs or broad indexes. Treat results as possible contact matches, not proof that orders belong to the same person. Contact matches are for authorized staff workflows and do not authorize customer access.
- Use normalized values for case-insensitive uniqueness; specify collation or canonicalization consistently.
- Use partial indexes for optional unique fields and active-only queries where appropriate.
- Index reservation expiry and queue/outbox processing fields.
- Add TTL indexes only for disposable ephemeral records (for example idempotency records after their safe retention period). TTL is asynchronous and must not enforce business correctness or delete orders, financial records or audit events.
- Measure index size and write cost. Do not index every field or every possible filter combination.
- Include index creation and verification in deployment/migration procedures; do not assume production indexes are created safely by application startup.

### Step 7: Define data types, invariants and MongoDB validation

- Store money as integer minor units (for BDT, poisha) or a documented Decimal128 strategy; never use JavaScript floating-point values for financial calculations.
- Use UTC timestamps and a single canonical serialization format.
- Use explicit enums for persisted states and validate allowed state transitions in the service layer.
- Add Mongoose validation and MongoDB collection-level JSON Schema validation for required fields, BSON types, bounds and allowed enums.
- Use unique indexes and conditional updates for invariants that must hold under concurrency; schema validation alone cannot enforce cross-document business rules.
- Use majority write concern and primary read preference with an explicitly selected transaction read concern for critical order, inventory and coupon-redemption transactions; document durability expectations and verify them against the chosen Atlas tier.
- Use optimistic concurrency/version fields for mutable records where conflicting edits must be detected.
- Define maximum document sizes, cart/order line counts, string lengths and embedded array lengths.
- Plan schema changes using expand → backfill → verify → contract steps, with a rollback strategy; do not make a breaking schema change in one deployment.

### Step 8: Define heavy-load data management

- Set explicit expected peak read/write rates, catalog size, order volume, retention growth and regional latency assumptions before selecting the production Atlas tier.
- Keep application instances stateless and reuse MongoDB clients per warm process; bound pool sizes, total connections, request concurrency and timeouts for serverless scaling.
- Calculate the maximum aggregate connection budget across expected application instances and workers; keep it below the Atlas connection limit with operational headroom. Cap deployment concurrency or use an appropriate connection-management option if this cannot be guaranteed.
- Keep transactions short and limited to correctness-critical writes; do not include external network calls, queue calls or slow computation inside a transaction. Keep transaction document count and checkout line count bounded.
- Use bounded retries for transient transaction conflicts, with jitter and a total deadline; do not retry permanent validation or authorization errors.
- Make public catalog reads index-backed, projected, paginated and cacheable. Keep checkout, inventory and financial reads authoritative.
- Move exports, analytics and expensive aggregations to background jobs. Use pre-aggregated/materialized report data when measurements justify it.
- Archive or expire only data covered by an approved retention policy. Never use TTL as a substitute for a retention design.
- Use a transactional outbox for events that must follow database commits; consumers and publishers must tolerate at-least-once delivery.
- Keep PII out of queue payloads and provider retry logs; background workers should resolve current, authorized contact data by reference only when needed.
- Define database maintenance windows and operational runbooks for index builds, data backfills, archival, compaction/storage growth, restore and rollback.
- Monitor slow queries, collection/index size, connection saturation, replication lag, transaction conflicts, storage growth and query-plan regressions.
- Scale vertically and tune indexes first; add read scaling, sharding or a separate search/analytics store only after load tests show a measured bottleneck and the consistency implications are documented.

### Step 9: Implement CSRF and origin protection

- Use `SameSite=Lax` or `Strict`.
- Validate `Origin` against an allowlist.
- Add CSRF protection for cookie-authenticated mutations.
- Validate content type.
- Limit request size.
- Enforce HTTP method allowlists.
- Require duplicate parameter rejection.

### Phase 3 acceptance criteria

- Schema validation rejects malformed input.
- Unknown fields, mass assignment and MongoDB operator injection attempts fail.
- Text containing markup or script-like content is stored/rendered as inert text unless an explicitly sanitized rich-text feature is approved.
- Origin and CSRF protections are verified.
- Private DTO fields cannot reach Client Components.
- Collection map, invariants, query patterns, index plan and retention policy are reviewed before feature schemas are built.
- Runtime, migration and backup database credentials have distinct least-privilege roles.
- Representative query plans use intended indexes and avoid collection scans for core storefront and order operations.
- Schema migrations are tested against both empty and populated test databases.
- The one-year normal-order and five-year returned/rejected-order contact-data retention jobs are tested; applicable financial-record retention is separately reviewed before production launch.

### Phase 3 verification record

- Server-only validation utilities reject unsafe object keys, prototype keys, duplicate URL parameters, overlong URLs and invalid pagination.
- Mutation requests are limited to allowlisted methods, same-origin requests, allowlisted content types and bounded bodies.
- ObjectIds, normalized text, safe finite integers and Bangladesh phone formats have focused server-validation tests.
- Contact retention has tested one-year ordinary and five-year returned/rejected calculations.
- The collection map, initial query/index candidates and contact-data retention schedule are documented.
- Code-complete: runtime database credentials, production replica-set/query-plan verification, schema migrations and an operational due-record retention worker remain provisioning/feature work for later implementation and verification.

---

## Phase 4: Product, Category and Image Management

### Step 1: Create product schemas

Define:

- Name
- Slug
- Short and detailed descriptions
- Brand
- Category
- Subcategory
- Status
- Base price in integer minor units (BDT poisha)
- Sale price in integer minor units
- Currency
- Variant IDs
- Images
- SEO fields
- Popularity score
- Schema version
- Created and updated timestamps

Only administrators with product permissions can update products.
Persist only canonical normalized keys used for uniqueness and lookup. Keep public catalog fields separate from administrative cost or supplier fields so storefront DTOs cannot accidentally disclose them.

### Step 2: Create variant models

Define variants by explicit attributes such as:

- SKU
- Size
- Color
- Storage capacity
- Weight
- Sale price override
- Status
- Barcode

Variant stock must be part of inventory, not freely editable client input.

### Step 3: Implement category management

- Create category hierarchy.
- Validate parent category existence.
- Prevent category cycles.
- Prevent deleting categories with active products.
- Require explicit reassignment or archival.

### Step 4: Implement secure product images

- Allow JPEG, PNG and WebP initially.
- Disable SVG until sanitization and isolated delivery are implemented.
- Validate MIME type and file signature.
- Limit file size and dimensions.
- Generate random storage filenames.
- Transform images to approved formats and sizes.
- Store images outside application execution storage.
- Use signed server-controlled uploads.
- Keep service secrets server-side.
- Enable malware scanning where available.

### Step 5: Implement product CRUD

- Explicitly allow permitted update fields.
- Never accept role, stock or price updates through uncontrolled bodies.
- Apply optimistic UI updates only after server confirmation.
- Invalidate or revalidate public cache entries.
- Write audit logs for price and status changes.

### Step 6: Implement product search

Initial version:

- MongoDB text or controlled field search
- Minimum search length
- Debounced frontend requests
- Search result limits
- Fixed sort allowlist
- Fixed filter allowlist
- Distributed search rate limit

Future version:

- Atlas Search or dedicated search service
- Typo tolerance
- Faceted search
- Autocomplete
- Search ranking

### Phase 4 acceptance criteria

- Category cycles are prevented.
- Only permitted product fields can be updated.
- Upload bypasses fail.
- Product and variant identifiers are unique.
- Search input cannot become a raw MongoDB query.
- Public cache is invalidated after updates.

---

## Phase 5: Inventory Consistency

See the [Phase 5 implementation plan](./docs/architecture/phase-5-inventory-consistency.md)
for readiness gates, data invariants, delivery sequence, and acceptance criteria.

### Step 1: Define inventory states

Use one authoritative balance document per variant/SKU and stock location:

```text
onHand
reserved
damaged
```

Define `onHand` as physical units at the location, including reserved and damaged units until they are disposed or moved out. `reserved` and `damaged` are subsets of `onHand`. Calculate `available = onHand - reserved - damaged`; do not store and independently update a second `available` counter. A sale commitment decreases both `onHand` and `reserved`; it is not a separate stock balance. A damaged return increments both `onHand` and `damaged`; disposal decrements both. A saleable return increments `onHand` only after inspection.

Create a unique compound index for `(variantId, locationId)`. If the business initially uses one location, still model a stable default location rather than making location semantics implicit.

Do not expose raw stock adjustments through the cart or public API.

### Step 2: Record inventory movements

Define movement types:

- Opening balance
- Stock received
- Stock reserved
- Reservation released
- Sale committed
- Sale cancelled
- Damaged stock
- Returned stock
- Damage/quarantine and disposal
- Inter-location transfer
- Manual adjustment

Every movement must include:

- Product
- Variant
- Location
- Quantity
- Movement type and unique operation key
- Before and after balance values
- Reason
- Actor
- Correlation ID
- Timestamp

Movement records are append-only. A balance update and its ledger movement must commit in the same MongoDB transaction. Add reconciliation jobs that compare movement totals with balance documents and alert on discrepancies; reconciliation must not silently overwrite balances.

### Step 3: Implement reservation

Use a MongoDB conditional update or transaction that atomically verifies and reserves stock.

The reservation must be:

- Variant-specific
- Quantity-specific
- Expiring
- Idempotent
- Correlated to the cart or checkout attempt
- Stored as a separate reservation record with explicit state and expiry

Use explicit reservation states such as `pending`, `committed`, `released` and `expired`; legal transitions must be conditional and idempotent.

Never rely on a read followed by an unprotected stock update.

### Step 4: Implement release and commitment

Implement separate idempotent operations:

- Reservation release
- Reservation commit
- Cancelled-order release
- Return-to-stock movement

Prevent duplicate release or commitment by transaction key and inventory ledger state.

### Step 5: Implement reservation recovery

Run an idempotent reservation-expiry worker that:

- Finds pending reservations past expiry using an indexed query
- Claims each reservation with a conditional state transition
- Releases stock and appends the ledger movement atomically
- Records the reason
- Can safely retry the same job
- Writes failures to monitoring

### Phase 5 acceptance criteria

- Concurrent attempts for final stock produce exactly one reservation.
- Reservation expiry is recoverable.
- Duplicate release operations do not change stock twice.
- Manual inventory adjustments require permission and audit information.
- Inventory ledger totals reconcile with calculated availability.

---

## Phase 6: Cart and Coupon Engine

### Implementation plan

See [Phase 6 Cart and Coupon Engine](./docs/architecture/phase-6-cart-coupon.md)
for scope, planning decisions, server-authoritative totals, coupon concurrency,
delivery-zone boundaries, inventory handoff rules, implementation steps,
verification gates, and acceptance criteria.

### Step 1: Implement server-validated cart

The server must recalculate:

- Product existence
- Variant existence
- Variant status
- Quantity limit
- Current price
- Sale price
- Weight
- Delivery eligibility
- Maximum purchasable quantity

The server must never trust:

- Submitted price
- Submitted discount
- Submitted stock
- Submitted delivery charge
- Submitted coupon value

### Step 2: Implement cart refresh

On refresh:

- Remove unavailable variants or mark them for removal.
- Update changed prices.
- Recalculate totals.
- Display changes clearly before checkout.
- Revalidate all totals at checkout.

### Step 3: Implement coupon validation

Validate:

- Coupon status
- Start and expiry times
- Minimum purchase
- Maximum discount
- Product eligibility
- Category eligibility
- Variant eligibility
- Per-customer or per-phone usage
- Global usage limit
- Concurrent redemption

Coupon redemption must be scoped, atomic and auditable.
Use a unique redemption key for the relevant customer/order scope and a conditional update or transaction for limited-use counters. The coupon, redemption record and order must not disagree if checkout aborts or retries.
Load-test popular limited-use coupons because a single global counter can become a hot document; document the alternative before introducing distributed counters.

### Step 4: Implement delivery charges

Keep delivery calculation server-side.

Use:

- District and area eligibility
- Package weight
- Volume or size if applicable
- COD service availability
- Configured shipping zones
- Free-delivery thresholds

Do not allow client-provided delivery charges.
Use integer minor-unit arithmetic and a documented rounding rule for every discount and delivery calculation. Validate quantity and total-line limits before loading product data or starting a transaction.

### Phase 6 acceptance criteria

- Cart totals match server data.
- Cart refresh exposes price changes.
- Coupons cannot be redeemed beyond limits.
- Delivery charges cannot be submitted by the client.
- Duplicate and concurrent coupon operations are safe.

---

## Phase 7: Order Transactions and Idempotency

### Implementation plan

See [Phase 7 Order Transactions and Idempotency](./docs/architecture/phase-7-order-transparency.md)
for implementation decisions, transaction boundaries, idempotency, immutable
order snapshots, stock/coupon coupling, state transitions, COD lifecycle,
verification gates, and acceptance criteria.

### Step 1: Create the order transaction

The order creation flow is:

1. Validate checkout input.
2. Normalize phone number.
3. Verify CAPTCHA server-side and apply abuse/risk checks.
4. Refresh the cart and authoritative prices.
5. Validate coupon.
6. Calculate delivery charge.
7. Atomically reserve stock.
8. Create order and ledger entries.
9. Commit the transaction.
10. Return the public order reference and per-order tracking token once.

For multi-document checkout, update stock balances, reservation records, coupon counters/redemption, order, `order_contacts`, idempotency outcome and outbox event in one bounded MongoDB transaction when they must succeed together. If the transaction cannot commit, no order, contact record, coupon usage or stock change may be left behind. Define which steps are deliberately outside the transaction and how they are retried.
Complete CAPTCHA provider calls and other network checks before opening the transaction; never call external services from inside a MongoDB transaction.

### Step 2: Implement idempotency

For order creation:

- Accept an explicit idempotency key.
- Scope the key to the anonymous checkout session and operation; do not treat unverified contact details as authenticated customer identity.
- Store a keyed request fingerprint (HMAC using a server-held secret), processing state and expiry in `idempotency_records`; do not store the full raw request as the idempotency record.
- Enforce uniqueness with a compound unique index on operation scope and key.
- Store the completed order reference.
- Return the existing order for a valid repeated request.
- Reject mismatched reuse.
- Expire keys only after an appropriate retention period.
- Handle concurrent first requests with a conditional insert/unique-index conflict and return the winning operation's result.

### Step 3: Implement order records

Store:

- Unpredictable public reference
- Internal reference
- Reference to separately protected `order_contacts` record
- Product and variant snapshots
- Quantities
- Authoritative price and discount
- Delivery charge
- Total
- Payment method
- Payment state
- Fulfillment state
- Risk state
- Cancellation reason
- Rejection reason
- Return state
- Schema version
- Timestamps

Store historical product names and prices. Do not rely on later product edits to describe an existing order.
Bound the number of lines and nested fields in an order. Keep order line snapshots embedded because they are immutable and read with the order; keep payment attempts, status history, audit events and courier events in separate referenced collections when they can grow independently. Define indexes for administrative queues and customer/order lookup from measured query patterns.

### Step 4: Implement order state transitions

Use explicit state transitions:

```text
Pending confirmation
  -> Confirmed
  -> Processing
  -> Assigned
  -> In transit
  -> Out for delivery
  -> Delivered

Pending or Confirmed
  -> Cancelled

Pending confirmation
  -> Rejected

Delivered
  -> Return requested
  -> Return approved
  -> Returned
  -> Refunded
```

Every transition must verify permission and legal previous state.
Authorized staff may accept or reject pending orders, record the rejection reason, and create an audit event. Rejection/cancellation must release any active stock reservation atomically. Contact-history matches are decision support only, not automatic grounds for rejection.

### Step 5: Implement COD lifecycle

- Mark COD collection as pending.
- Record courier collection events.
- Record returned COD status.
- Separate delivery state from payment state.
- Reconcile COD collections in finance reports.

### Phase 7 acceptance criteria

- Simultaneous final-stock checkout creates exactly one order.
- Repeated idempotency keys do not create duplicate orders.
- No client can alter prices or delivery charges.
- Invalid state transitions are rejected.
- Transaction failure rolls back stock and order records.
- Existing order snapshots remain correct after product edits.
- Transient transaction conflicts retry only within a bounded deadline.
- A transaction never contains an external network or queue call.

The order transaction must also insert an `outbox_events` record in the same commit. A separate publisher delivers outbox events to the queue at least once; consumers must be idempotent. Do not rely on an external queue publish occurring atomically with a MongoDB commit.

---

## Phase 8: Guest Checkout and Customer Order Access

### Implementation plan

See [Phase 8 Guest Checkout and Customer Order Access](./docs/architecture/phase-8-guest-checkout-tracking.md)
for checkout UX/API boundaries, CAPTCHA and distributed abuse controls,
tracking-token privacy, staff contact-history rules, implementation sequence,
test plan, and acceptance gates.

### Step 1: Create guest checkout

Customer checkout requires:

- Full name
- Normalized phone number
- Gmail address; validate normal email syntax and require the domain to be exactly `gmail.com`
- District
- Delivery address
- Optional order note
- Selected delivery zone
- COD confirmation

Accept a Bangladesh mobile number only when it matches the agreed local 11-digit format (for example `01[3-9]` followed by eight digits); normalize it to a canonical international representation for storage and lookup. Do not claim that syntax validation proves the number is active or belongs to the submitter. Phone OTP is not required for checkout in this plan. A Gmail-domain check is format validation and does not prove email ownership.

Verify a CAPTCHA challenge server-side before order creation, and combine it with distributed IP/contact-based rate limits, request-size limits, idempotency and abuse monitoring. CAPTCHA is only one anti-automation signal and does not replace these controls.

### Step 2: Protect customer data

- Restrict address and phone access by permission.
- Mask personal data for Customer Support unless access is required.
- Allow authorized staff to search prior orders using privacy-preserving phone/email lookup keys and audit each access. Label results as possible matches unless staff explicitly creates an audited operational association; never treat that association as public authentication.
- Treat a contact match as a possible match only: phone numbers can be shared or reassigned, and email/phone values are unverified at checkout.
- Do not let a customer view a history of orders by entering a phone number or email alone.
- Show customers only the individual order associated with its secret tracking token.
- Give staff customer-history access only through audited, role-authorized views.
- Permit staff to review prior possible matches and accept/reject an order with a documented reason; do not automatically reject solely because a phone/email match exists.
- Never expose personal data in public search endpoints.
- Never include personal data in cache keys or public cache.
- Never include full phone numbers or addresses in logs.

### Step 3: Implement order tracking

Use an unpredictable public order reference plus a separate high-entropy, per-order tracking token. Store only a hash of the token, avoid logging it, and exchange it for a short-lived restricted tracking session where practical. The token must grant access only to that one order and support revocation/rotation.

Tracking should return only:

- Status
- Public milestones
- Expected delivery context
- Minimal masked customer information

Apply tracking rate limiting.
Do not treat the public order reference as a secret or authorization credential.

### Step 4: Protect token delivery and loss

- Show the tracking token only on the successful order confirmation page; do not send it to an unverified email or phone.
- Do not include the token in analytics, application logs, third-party resource referrers or support telemetry.
- Set a restrictive Referrer Policy and keep third-party scripts off confirmation/tracking pages.
- Explain that losing the token requires a manual support process; support must not disclose order details based only on a matching phone number or email.
- Provide token revocation/rotation only through an authorized, audited process.

### Phase 8 acceptance criteria

- Guest checkout works without account registration.
- Phone input accepts only the configured 11-digit Bangladesh mobile format; email is required and must have the exact `gmail.com` domain.
- Order reference enumeration fails.
- CAPTCHA and distributed checkout limits are enforced server-side.
- Invalid Bangladesh phone formats are rejected; valid format is not represented as phone ownership verification.
- Per-order tracking tokens do not expose other orders or sensitive contact details.
- Tracking data is minimized.
- Contact-based order history is available only to authorized staff and is audited.

---

## Phase 9: Storefront

### Implementation plan

See [Phase 9 Storefront](./docs/architecture/phase-9-storefront.md)
for route structure, Server/Client Component boundaries, shopping-flow UX,
SEO, cache, accessibility, performance, test plan, and acceptance gates.

### Step 1: Build core pages

- Homepage
- Category listing
- Product details
- Search results
- Cart
- Checkout
- Order confirmation
- Order tracking
- Return request

### Step 2: Implement SEO

- Server-render public pages.
- Generate unique metadata.
- Generate structured product data only for accurate public fields.
- Generate sitemap.
- Add canonical URLs.
- Avoid exposing private or unavailable products.
- Add Open Graph metadata.

### Step 3: Optimize storefront rendering

- Server Components by default.
- Minimize Client Components.
- Optimize images.
- Add image dimensions.
- Lazy-load below-the-fold content.
- Paginate product listings.
- Debounce search input.
- Use public cache only for public data.

### Phase 9 acceptance criteria

- Core shopping flows work on mobile and desktop.
- Public pages are crawlable and correctly indexed.
- No private responses are publicly cached.
- Loading and error states are clear.
- Product unavailable states are handled safely.

---

## Phase 10: Returns and Refunds

### Step 1: Create return requests

Require:

- Verified order access
- Delivered order state
- Allowed return window
- Return reason
- Optional evidence
- Quantity and variant checks

### Step 2: Implement approval workflow

Roles must be able to:

- Read return requests
- Approve returns
- Reject returns
- Schedule courier return
- Receive returned goods
- Record restocking or damage

### Step 3: Implement refund records

For COD:

- Record refund amount and reason.
- Record refund approval.
- Record payout or account-credit state.

For external payment methods:

- Wait for provider confirmation.
- Use server-side provider APIs.
- Use signed webhooks.
- Prevent duplicate refund events.
- Never return payment success based only on browser response.

### Phase 10 acceptance criteria

- Unauthorized refund attempts fail.
- Return approval requires valid state and permission.
- Refund is only recorded once.
- Restocking uses the inventory ledger.
- Refund audit logs include before and after values.

---

## Phase 11: External Integrations

### Step 1: Design integration boundaries

External integrations may include:

- SMS
- Email
- Courier
- Payment gateway
- Image storage
- CAPTCHA / bot challenge provider

Keep all provider secrets server-side.
For CAPTCHA, verify the challenge token with the provider from the server, validate the expected site/action and expiry, and reject replayed, expired or invalid results. A client-side “captcha passed” flag is never trusted.

### Step 2: Implement webhooks

Every webhook must:

1. Verify provider signature.
2. Verify timestamp if supported.
3. Enforce replay protection.
4. Validate event type.
5. Validate referenced records.
6. Verify payload schema.
7. Use idempotency.
8. Log safely.
9. Reject invalid signatures.

### Step 3: Implement retries

- Add exponential backoff.
- Set bounded retry counts.
- Use dead-letter handling.
- Record provider response codes.
- Do not retry malformed or permanently rejected events.

### Step 4: Implement degradation

- Courier outages must not prevent order creation.
- Email and SMS failures must not mark an order as failed.
- Payment provider outages must fail safely and preserve transaction state.
- CAPTCHA verification failure must not silently bypass bot protection; use an approved alternate challenge or temporarily reject new checkout attempts with a safe response.

### Phase 11 acceptance criteria

- Invalid webhook signatures are rejected.
- Duplicate events are safe.
- Provider outages are handled.
- Background retries are bounded.
- Raw credentials and sensitive provider bodies are not logged.

---

## Phase 12: Cache, Rate Limiting and Queue

### Step 1: Configure distributed rate limiting

Use Redis or managed edge limits for:

- Product listing
- Search
- Admin login
- Checkout
- Order tracking
- Return request
- Admin mutation endpoints
- Image uploads

Use initial conservative limits and tune from legitimate traffic.
Use an atomic Redis operation or managed rate-limit service; do not implement a check-then-increment race with separate commands. Limit request body size and expensive work before database access.

### Step 2: Implement fail-safe behavior

| Operation | Redis unavailable |
|---|---|
| Public product reads | Continue with database fallback |
| Public listing cache | Continue with database fallback |
| Checkout | Fail closed |
| Admin login | Fail closed |
| Stock transaction | Continue via MongoDB |

Rate limiting must never rely on process-local memory.

### Step 3: Define cache categories

Public cache may contain:

- Product information
- Public category data
- Public listings
- Public banners

Private cache must never include:

- Admin dashboards
- Customer histories
- Order details
- Personal information
- Sales or finance reports

### Step 4: Implement cache invalidation

Invalidate or revalidate on:

- Product update
- Price update
- Discount update
- Status update
- Category update
- Inventory update
- Banner update

Stock-sensitive checkout must always verify inventory in MongoDB.

### Step 5: Implement background jobs

Move non-critical work to queues:

- Order confirmation email
- SMS delivery
- Report generation
- CSV exports
- Invoice generation
- Low-stock notifications
- Analytics aggregation
- Courier synchronization

Jobs must be:

- Idempotent
- Bounded
- Retryable
- Observable
- Protected against duplicates

### Phase 12 acceptance criteria

- Rate limits work across multiple application instances.
- Redis outage behavior is tested.
- Private responses are not publicly cached.
- Cached public prices are invalidated.
- Queue failures, retries and dead letters are observable.

---

## Phase 13: Reporting and Audit

### Step 1: Implement audit logs

Log:

- Admin login and logout
- MFA failure
- Session revocation
- Permission denial
- Product price changes
- Stock adjustments
- Order cancellation
- Status changes
- Refund records
- Return approval
- Invalid webhook signatures
- Rate-limit violations

Never log passwords, session tokens, OTP codes or raw payment credentials.
Do not place complete request bodies, addresses, phone numbers, webhook payloads or authentication headers in logs. Apply field-level redaction before records leave the application process.

### Step 2: Record audit event details

Each audit event should include:

- Actor ID
- Actor role
- Action
- Resource type
- Resource ID
- Timestamp
- Request correlation ID
- Relevant before and after values
- Required reason

Application runtime credentials should not be able to modify or delete audit logs. Use an insert-only database role or a separate append-only audit sink where supported, and restrict audit read access. Retain/export audit events according to the approved policy.

### Step 3: Implement reports

Reports should cover:

- Daily sales
- COD collection
- Cancelled orders
- Refunds
- Inventory value
- Low stock
- Return activity
- Product performance

Large reports must use background jobs and restricted downloads.

### Phase 13 acceptance criteria

- Sensitive operations produce audit records.
- Audit records are append-only from application access.
- Report permissions match RBAC.
- Report downloads expire or require authorization.
- Financial totals reconcile with order records.

---

## Phase 14: Observability and Operations

### Step 1: Implement monitoring

Monitor:

- Application errors
- P95 latency
- Database latency
- Database connection count
- Slow-query count and query-plan regressions
- MongoDB collection and index size
- Storage growth and replication lag
- Transaction conflicts, aborts and retry counts
- Pool wait time and connection saturation
- Redis latency
- Queue backlog
- Queue failure rate
- Inventory transaction failures
- External provider failures
- Security event volume

### Step 2: Create alerts

Create alerts for:

- Elevated login failures
- Elevated checkout failures
- Stock reservation failures
- Invalid webhook signature spikes
- Redis or database outage
- Queue backlog
- Backup failure
- Error-rate thresholds
- Abnormal order volume

### Step 3: Create runbooks

Document:

- Database outage
- Redis outage
- Queue outage
- Provider outage
- DDoS event
- Admin account compromise
- Data exposure
- Malicious upload
- Credential rotation
- Service rollback
- Backup restore

### Phase 14 acceptance criteria

- Critical operations are traced.
- Alerts identify owner and runbook.
- Redis and database failure behavior is monitored.
- Incident reports can use correlation IDs.
- Operator access is least-privilege.

---

## Phase 15: Security Testing

### Step 1: Static testing

In CI run:

- Strict TypeScript checking
- ESLint
- Dependency audit
- Secret scanning
- Semgrep or equivalent static analysis
- Container or infrastructure scanning where applicable

### Step 2: Dynamic testing

Test with:

- OWASP ZAP
- Burp Suite or equivalent
- API authorization testing
- Authentication testing
- Input validation testing
- Header validation

### Step 3: Business logic testing

Test:

- Concurrent checkout
- Duplicate order submission
- Coupon race conditions
- Unauthorized refunds
- Stock race conditions
- Customer history access
- Role escalation
- Guest order enumeration
- Reservation release and commitment duplicates
- Courier duplicate webhooks
- Nested/unknown input fields, MongoDB operator-shaped keys and mass assignment
- HTML/script-like text rendered in every supported output context
- Oversized bodies, deeply nested JSON, oversized arrays and invalid file payloads
- ReDoS-style search strings and expensive query/pagination parameters
- Invalid phone formats and invalid/non-Gmail email addresses
- Contact-data retention expiry, anonymization and tracking-token revocation

### Step 4: Infrastructure testing

Test:

- WAF rules
- TLS configuration
- Security headers
- MongoDB network access
- Redis network access
- Backup restoration
- Database credentials

### Step 5: Privacy testing

Verify:

- Logs omit sensitive fields
- Private responses are not publicly cached
- Customer exports are authorized
- Deleted or retained records follow policy
- Third-party payloads are minimized

### Phase 15 acceptance criteria

- OWASP ASVS 5.0.0 Level 2 risk controls pass.
- No high or critical unresolved vulnerabilities remain.
- Authorization tests cover every role and permission.
- Critical security findings have documented remediation.
- Phone, email-domain, CAPTCHA and contact-history rules match the approved checkout requirements.

---

## Phase 16: Backup and Disaster Recovery

### Step 1: Configure database protection

- Automated backups
- Point-in-time recovery
- Secure encrypted backup storage
- Separate backup access permission
- Defined retention
- Separate development and production recovery paths

### Step 2: Define targets

Set and document:

- RPO
- RTO
- Recovery owner
- Recovery verification
- Maximum acceptable lost transactions
- Backup verification frequency

### Step 3: Test restoration

Restore a backup into an isolated environment.

Verify:

- Schema compatibility
- Application startup
- Critical order data
- Inventory data
- Customer access
- Audit log integrity
- Operational read and write behavior
- Reapply post-backup privacy deletion/anonymization events before restored data is made available, so an older backup cannot silently resurrect expired customer details

### Phase 16 acceptance criteria

- Backup is automated.
- Restoration has been completed successfully.
- RPO and RTO are agreed.
- Restore evidence is stored.
- Backup credentials are rotated and least-privilege.

---

## Phase 17: Load and Reliability Testing

### Step 1: Establish SLO targets

Before load testing, agree targets for:

- Homepage P95 latency
- Product detail and admin P95 latency
- Product listing P95 latency
- Search P95 latency
- Checkout P95 latency
- P99 latency for critical routes
- Checkout error rate
- Database availability
- Queue delay
- Redis availability
- Order transaction success
- Expected peak requests/second and concurrent checkouts
- Maximum acceptable database connection use and queue backlog

Set numeric SLOs and the expected capacity envelope before release; "handles heavy load" is not a measurable acceptance criterion. Record required capacity headroom and the alert or scaling action when the envelope is exceeded.

### Step 2: Create load scenarios

Using k6 or Artillery, test:

1. Homepage traffic spike
2. Product listing spike
3. Search concurrency
4. Product detail traffic
5. Simultaneous checkout
6. Final-stock purchase race
7. Coupon race
8. Admin dashboard traffic
9. Queue backlog
10. Redis outage
11. Database latency increase
12. External provider delay

Use production-like data volume and realistic document shapes, index sizes, traffic mix and concurrency. Run ramp-up, sustained-load, burst and soak tests; a small empty database is not a valid high-load test. Record baseline and peak results, explain plans, connection usage, transaction contention and storage/index growth.

### Step 3: Verify failure behavior

Test:

- Redis unavailable
- MongoDB connection failure
- Queue unavailable
- Courier provider unavailable
- Image provider unavailable
- Email or SMS provider unavailable
- Partial deployment rollout
- Transaction conflict and primary stepdown
- Database connection-pool saturation
- Large report/export request
- Background queue retry and dead-letter recovery
- CAPTCHA provider outage and invalid/expired challenge behavior

### Phase 17 acceptance criteria

- Agreed P95 latency targets pass.
- No overselling occurs.
- Checkout failure is safe and observable.
- Redis and external provider failures degrade predictably.
- Queue backlog recovers.
- Core query plans remain index-backed at expected data volume.
- Database pool, storage, index size and transaction retry rates remain within agreed limits.

---

## Phase 18: Production Release

### Step 1: Production configuration

- Configure production domain.
- Configure HTTPS and HSTS.
- Configure CDN, WAF and DDoS protection.
- Configure bot management.
- Configure trusted proxy IP settings.
- Configure database network restrictions.
- Configure Redis restrictions.
- Configure upload provider.
- Configure monitoring and alert routing.

### Step 2: Deployment pipeline

The pipeline must:

- Install locked dependencies.
- Run type checking.
- Run linting.
- Run unit and integration tests.
- Run security scanning.
- Build production application.
- Run migration or validation scripts.
- Deploy safely.
- Run smoke tests.
- Support rollback.

### Step 3: Pre-release verification

- Complete security review.
- Complete performance review.
- Verify backups.
- Verify incident runbooks.
- Verify MFA for administrators.
- Verify SMTP, SMS and courier credentials.
- Verify webhook endpoints.
- Verify monitoring alerts.
- Complete production acceptance testing.

### Step 4: Controlled release

- Enable maintenance or deployment protection if required.
- Start with a controlled release.
- Monitor checkout success.
- Monitor stock and inventory transactions.
- Monitor login, CAPTCHA and checkout abuse.
- Monitor queue and database health.
- Define a rollback decision point.

### Phase 18 acceptance criteria

- Production smoke tests pass.
- Admin MFA works.
- Guest checkout works.
- COD order creation works.
- Tracking verification works.
- Audit logs are active.
- Alerts and on-call routes are active.
- Rollback is prepared and tested.

---

## 4. Development Rules

Every implementation task must include:

- Server-side validation
- Server-side authorization
- Required audit events
- DTO and data minimization
- Idempotency where relevant
- Safe error responses
- Structured logs
- Unit or integration tests
- Security test where the feature is sensitive

Never implement a mutation without confirming:

- Who can execute it
- What exact fields are accepted
- What authoritative server data determines the result
- How repeated requests behave
- How failures are rolled back
- What audit event is created

---

## 5. Definition of Done

### Functionality

- [ ] Product and category management works.
- [ ] Variants and inventory work.
- [ ] Database invariants hold under concurrent writes.
- [ ] Guest checkout works.
- [ ] COD orders work.
- [ ] Delivery charges are accurate.
- [ ] Order tracking is secure.
- [ ] Customer order access is protected.
- [ ] Returns and refunds work.
- [ ] Reports reconcile.

### Security

- [ ] Authentication is secure.
- [ ] MFA protects privileged users.
- [ ] Authorization is checked server-side.
- [ ] Rate limiting is distributed.
- [ ] Input validation is server-side.
- [ ] NoSQL operator injection and mass-assignment testing passes.
- [ ] Untrusted text is rendered inert and no user input is executed.
- [ ] File, query, body-size and pagination limits are enforced.
- [ ] XSS testing passes.
- [ ] CSRF and origin protections pass.
- [ ] IDOR and BOLA testing passes.
- [ ] File uploads are isolated and validated.
- [ ] Webhooks verify signatures.
- [ ] Sensitive data is absent from logs.
- [ ] Database users follow least privilege.
- [ ] Session revocation is verified.
- [ ] Audit logging is active.

### Reliability

- [ ] Backups are automated.
- [ ] Backup restoration is tested.
- [ ] Schema migrations are tested on populated data and have rollback plans.
- [ ] Inventory ledger and balance reconciliation is monitored.
- [ ] Queue failures recover safely.
- [ ] Redis failure behavior is tested.
- [ ] Database outage behavior is documented.
- [ ] Error monitoring is active.
- [ ] Critical state transitions are audited.

### Scalability

- [ ] Database queries are indexed.
- [ ] Query plans have been verified with production-like data.
- [ ] Product listings use pagination.
- [ ] Public caching is configured.
- [ ] Private responses are not cached publicly.
- [ ] Background jobs are idempotent.
- [ ] Connection pools are bounded.
- [ ] Slow queries, connection saturation, storage growth and transaction conflicts are monitored.
- [ ] Load tests pass agreed targets.
- [ ] Critical failures are alertable.

---

## 6. Final Architecture Principle

Security first. Performance by design. Database consistency always.

Do not trade database consistency for speed.

Do not trade security for convenience.

Do not introduce new infrastructure until measured need requires it.

Build one secure modular monolith. Split it into services only after measured traffic or organizational scale justifies the additional operational cost.

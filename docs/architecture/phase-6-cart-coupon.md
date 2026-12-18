# Phase 6: Cart and Coupon Engine

## Status

Planning complete; implementation not started.

Phase 6 adds a server-authoritative guest cart, server-validated coupons,
and server-calculated delivery charges. It does not create orders, reserve
inventory, process payment, or expose inventory balances. Stock reservation
and atomic coupon/order redemption remain Phase 7 responsibilities.

## Scope and prerequisites

- Phase 5 reservation repository contracts and invariants are available.
- Phase 4 catalog variants provide `variantId`, SKU, status, price override,
  category, product, and text attributes.
- Checkout remains guest-first; customer accounts are not a prerequisite.
- The implementation will be API-first. No storefront or admin UI is included.
- Public responses use `private, no-store` and never expose catalog cost,
  internal stock, coupon counters, or administrative delivery rules.

## Planning decisions

- Use one opaque, random, HTTP-only cart identifier cookie. The cookie is not
  authorization and must not contain cart or customer data.
- Store guest cart state in the `carts` collection; expire abandoned carts.
- Key cart mutations by variant ID and validate each mutation independently.
- Reject unknown fields, submitted prices, discounts, stock, totals, and
  delivery charges.
- Allow at most 20 unique cart lines and 1,000 units per variant line.
- Use integer BDT poisha for all prices and fees. Percentage discounts use
  integer basis points and round fractional poisha down:
  `floor(subtotal * percentageBasisPoints / 10000)`. Fixed discounts are capped
  by the eligible subtotal and the coupon's maximum discount.
- The variant's effective price is the active product/variant authoritative
  price: sale price for the variant when present, otherwise `priceOverride`
  or the product base/sale price according to catalog rules.
- Coupon codes are canonicalized to uppercase and validated only from the
  server-side coupon document.
- Delivery zones are server-owned records. The initial model supports district
  and area eligibility, base fee, optional weight fee, and free-delivery
  threshold. No production district, area, or fee values are assumed.
- Cart refresh checks catalog status and variant availability. It reports
  removals and price changes but never returns raw stock or damaged quantity.
- Coupon validation is quota-aware where possible, but actual redemption
  counters and the order/coupon/redemption transaction belong to Phase 7.

## Domain contracts

### Cart

Store a bounded cart document with:

- opaque cart ID and random cookie key
- variant lines containing only `variantId` and quantity
- server snapshot of effective unit price, product/variant name, SKU,
  attributes, weight data, and delivery eligibility
- canonicalized coupon code or coupon ID
- created, updated, and expiry timestamps
- optimistic `revision` for conflicting refresh/update operations

Do not embed product descriptions, images, audit history, or unbounded arrays.
Variant snapshots remain immutable to the historical cart update; they are
refreshed from catalog data on every refresh and checkout handoff.

### Coupon

Store:

- canonical code
- status: `draft`, `active`, `paused`, or `expired`
- fixed or percentage type
- fixed amount or percentage in basis points
- maximum discount
- minimum purchase
- start and end timestamps
- product, category, variant, and perhaps excluded-variant eligibility
- global usage limit and used count
- optional per-customer or normalized-phone usage limit
- maximum discount and scope metadata
- created/updated timestamps

Coupon redemption records require a unique redemption key, coupon ID,
scope/correlation ID, state, normalized customer key only when supplied, usage
timestamps, and expiry for any non-committed hold. Raw phone and email values
must not enter coupon logs or queue payloads.

### Delivery

Add numeric delivery fields only when they can be validated safely:

- parcel weight in integer grams
- optional length, width, and height in integer millimeters

Do not reuse the existing free-text variant weight attribute as numeric
shipping data. Add server-validated update fields and migration rules for
existing variants rather than silently treating text as a number.

Store:

- district and area codes
- COD enabled
- base fee in poisha
- optional fee per weight tier or kilogram
- optional volumetric divisor
- free-delivery threshold
- active/archive state

## Repositories and invariants

- Add server-only cart, coupon, redemption, and delivery repositories.
- Add bounded projections and indexes for cart expiry, active coupon code,
  redemption scopes, and delivery zone lookup.
- Use optimistic revision checks for mutable cart refreshes.
- Use a conditional update or transaction for coupon holds and usage counters.
- Enforce coupon global/per-scope limits atomically; never decrement counters
  twice for an idempotent retry.
- Load at most 20 variant IDs and 20 coupon/delivery records per operation.
- Complete all external work before any MongoDB transaction.
- No cart, coupon, or delivery mutation occurs inside an inventory transaction.
- Delivery amounts and coupon discounts are recomputed for every cart refresh
  and checkout handoff; client totals are never persisted as authority.

## API surface

The exact request/response shapes require implementation-time route contracts,
but the intended surfaces are:

### Public cart

- `GET /api/cart`
- `POST /api/cart/items`
- `PATCH /api/cart/items/[variantId]`
- `DELETE /api/cart/items/[variantId]`
- `POST /api/cart/refresh`
- `DELETE /api/cart`

All mutations require the opaque cart cookie and strict Zod input validation.
Unknown cart IDs return an empty server-created cart, never a cross-user cart.

### Public coupon and delivery

- `POST /api/cart/coupon` validates and attaches a coupon.
- `DELETE /api/cart/coupon` detaches it idempotently.
- `POST /api/cart/delivery-quote` calculates an authoritative quote from
  district/area and current server cart state.
- `GET /api/delivery/zones` exposes only active customer-safe zone metadata.

These endpoints accept no price or delivery amount. Failed quote requests
describe eligibility and validation errors without leaking coupon counter
details.

### Protected administration

- Staff coupon create/list/update/archive operations, guarded by explicit
  coupon permissions to be added in the authorization plan.
- Staff delivery-zone create/update/archive operations, guarded by explicit
  delivery permissions.
- Coupon usage and redemption views require audit permission and bounded
  pagination.
- No public endpoint exposes coupon counters or usage records.

Until staff permissions are finalized, do not reuse broad product or inventory
permissions for coupon and delivery administration.

## Cart totals

For each variant line calculate:

1. Variant exists and belongs to an active product.
2. Variant status is active.
3. Quantity is a positive integer within line limits.
4. Effective unit price is server-side.
5. Line subtotal is unit price multiplied by quantity.
6. Weight and dimensions are server-derived from catalog data.
7. Available-purchase status is read from inventory for the `MAIN` location
   or an explicitly selected delivery location; the public response never
   exposes raw counts.

Cart totals include merchandise subtotal, coupon discount, eligible shipping
fee, and grand total. Delivery and coupon eligibility are independent:

- coupon first produces an eligible subtotal and bounded discount
- delivery fee is calculated from the post-discount package facts or on the
  configured policy
- grand total is merchandise subtotal minus coupon discount plus delivery fee

The exact post-discount delivery policy must be named in configuration and
tested. The plan initially allows free delivery after configurable thresholds;
implementation must not silently switch between two interpretations.

## Coupon concurrency

- Canonical codes and redemption scope keys are unique.
- Applying the same coupon with the same cart ID is idempotent.
- Reapplying a coupon after a cart revision revalidates eligibility.
- Global usage increments are conditional: `usedCount < usageLimit`.
- Per-phone or per-customer counters use separate scoped redemption documents
  plus uniqueness constraints.
- A checkout redemption hold is outside public cart apply behavior and expires
  consistently with cart state. Phase 7 converts or rolls it back in the order
  transaction.
- Repeated requests with a different coupon payload or scope reuse the same
  idempotency key only for the original fingerprint; otherwise return conflict.
- Load testing is required for popular global-limit coupons; document any hot
  document mitigation before using distributed counters.

## Reservation boundary

Phase 6 may report maximum purchasable quantity and unavailable variants.
It must not:

- call `reserve`, `commit`, or `release` for cart operations
- create or mutate stock reservations
- decrement balances
- create a fake or preliminary inventory movement
- allow checkout to submit a cart-stock value

Phase 7 will bind cart refresh, coupon hold/redemption, stock reservation,
order creation, contact creation, and idempotency outcome in the defined
transaction boundary.

## Implementation sequence

1. **Contracts and pure rules**
   - Add strict cart, coupon, coupon-eligibility, delivery-zone, and shipping
     quote schemas.
   - Add integer money and percentage-basis-point arithmetic.
   - Add canonicalization, line limits, unknown-key rejection, and invariant tests.
2. **Catalog and numeric shipment fields**
   - Add optional numeric grams and dimension fields for variants.
   - Add an `expand -> backfill -> verify -> contract` migration strategy.
   - Existing text `attributes.weight` remains display text, not shipping authority.
   - Update variant DTOs and repository projections without changing public
     inventory exposure.
3. **Cart persistence**
   - Add `carts` indexes and repository operations.
   - Add opaque cookie creation and expiry cleanup.
   - Implement bounded add/update/remove/clear/refresh operations.
   - Snapshot authoritative product/variant facts while keeping refreshable references.
4. **Coupon persistence and engine**
   - Add coupon and redemption repositories.
   - Implement status, date, minimum subtotal, scope, and usage validation.
   - Implement fixed/percentage discounts and maximum-coupon limits.
   - Implement idempotent attach/detach and conditional quota holds.
5. **Delivery zones and quote engine**
   - Add staff-managed zone contracts and repositories.
   - Implement district/area/COD/weight/dimension/free-threshold rules.
   - Implement a public quote endpoint that returns only quote data.
6. **Public routes and auditing**
   - Add cart, coupon, and delivery route handlers.
   - Require same-origin and CSRF controls for cookie-authenticated mutations.
   - Audit coupon/delivery changes and coupon denial rates without logging PII.
7. **Integration and verification**
   - Use disposable MongoDB and transaction-capable tests where concurrency is
     defined.
   - Run all existing tests, typecheck, lint, formatting, dependency audit,
     and production build.

## Test plan

- Contract tests for unknown keys, line limits, quantity overflow, coupon
  bounds, basis-point rounding, code canonicalization, and invalid zones.
- Pure cart tests for removed products, archived variants, price overrides,
  sale prices, quantity limits, total arithmetic, and stale revision refresh.
- Repository tests for cart expiry, orphaned variant IDs, deterministic
  snapshots, and cookie/cart isolation.
- Coupon tests for start/end, inactive status, minimum purchase, product,
  category, variant, global limit, and per-phone/per-customer limits.
- Concurrency tests for the last coupon quota unit and duplicate apply/clear
  retries.
- Delivery tests for district/area, COD, weight tiers, dimensions, and free
  thresholds.
- Route tests for unauthenticated public access rules, CSRF failures,
  malformed IDs, mass assignment, cross-cart access, and sensitive field leakage.
- Integration tests for cart/coupon/delivery data consistency and replica-set
  conditional update behavior.

## Acceptance criteria

- Cart totals are recalculated exclusively from active server-side catalog data.
- Clients cannot submit or persist a price, stock quantity, discount, or
  delivery charge.
- Price changes and unavailable variants are visible through refresh results.
- A cart cannot exceed 20 lines or 1,000 units for one variant.
- Percentage and fixed discounts use deterministic integer arithmetic.
- Coupon status, date, eligibility, maximum discount, and quota limits are
  enforced under concurrent requests.
- Duplicate attach/detach and retry operations do not alter quota twice.
- Delivery quotes require known district/area rules and cannot be supplied by
  the client.
- Public APIs leak neither stock counts nor coupon/delivery administration data.
- Phase 6 creates no order or inventory stock/movement changes.
- Existing quality checks and the production build pass.

## Operational blockers and follow-up

- Phase 5 live replica-set verification remains external and is not declared
  complete until the inventory integration suite passes.
- Phase 6 delivery zone, weight, and free-threshold values require business
  configuration; the implementation will not invent production shipping rates.
- Coupon policy and abuse limits require agreed global/per-phone/per-customer
  semantics before staff configuration.
- Redis is deferred until measured cart/rate-limit pressure requires it.

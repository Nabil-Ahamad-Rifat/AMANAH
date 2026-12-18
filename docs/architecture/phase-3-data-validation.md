# Phase 3 Data and Validation Foundation

## Collection map

| Collection            | Ownership                                       | Key patterns and retention                                       |
| --------------------- | ----------------------------------------------- | ---------------------------------------------------------------- |
| `admins`              | Staff identity and role metadata                | Session and secret data excluded; retain with account lifecycle  |
| `order_contacts`      | Protected PII for an order                      | One record per order; remove at normal/returned retention expiry |
| `products`            | Public catalog                                  | Embed only bounded images and references; active catalog records |
| `product_variants`    | Independent SKU attributes and prices           | Inventory and stock remain separate                              |
| `categories`          | Category hierarchy                              | Parent changes must be cycle-safe                                |
| `inventory_locations` | Warehouse/store identifiers                     | Retain stable canonical codes                                    |
| `inventory_balances`  | Authoritative SKU/location balance              | Unique `(variantId, locationCode)`                               |
| `inventory_movements` | Append-only stock ledger                        | Retain according to approved accounting policy                   |
| `stock_reservations`  | Reservation lines                               | Group by reservation ID; expire and index by state               |
| `carts`               | Optional server cart                            | Bound line count and expiry                                      |
| `orders`              | Product, price and lifecycle snapshots          | Contact data is referenced separately                            |
| `order_access_tokens` | One per-order tracking token hash               | Raw token never stored                                           |
| `order_events`        | Append-only lifecycle history                   | Unbounded event volume                                           |
| `payment_attempts`    | Provider reconciliation                         | Never store raw card data                                        |
| `idempotency_records` | Scoped request fingerprints and outcomes        | TTL only after safe expiry                                       |
| `coupons`             | Coupon rules and counters                       | Bound definitions                                                |
| `coupon_redemptions`  | One redemption record                           | Use uniqueness and transactions for concurrency                  |
| `returns`             | Return request and lifecycle                    | Reference order lines                                            |
| `audit_events`        | Restricted append-only security/business events | Separate retention and access policy                             |
| `webhook_inbox`       | Provider event deduplication                    | Unique `(provider, eventId)`                                     |
| `outbox_events`       | Minimal transactional events                    | PII-free; at-least-once consumers                                |

## Validation and query boundaries

- Application inputs use strict Zod schemas and explicit DTO mapping.
- Request object keys beginning with `$`, containing `.`, or using prototype-related names are rejected.
- MongoDB filters and updates are allowlisted and never accept raw client operators.
- Repository APIs expose domain operations, not raw `find(filter)` or `update(id, body)` operations.
- IDs are validated as ObjectIds before lookup.
- Search and pagination parameters are bounded; cursor pagination is used for changing or large datasets.
- Money is stored in integer minor units (poisha for BDT).
- Timestamps use UTC; persisted state values and transitions are enumerated and checked in services.
- Safe integers and finite numbers are required for numeric application values; ObjectId strings are validated and canonicalized before lookup.
- Bangladesh phone inputs are normalized to the `+880` canonical form.
- Mutation requests are limited to documented HTTP methods, same-origin requests, allowlisted content types and a 1 MiB body limit.

## Retention

Normal closed orders use a one-year contact-data retention period from the order terminal closure timestamp. Returned or rejected orders use five years from return/rejection closure. The retention job must anonymize/removal PII and tracking access, preserve non-PII order/financial records, and write an audit event without deleted PII. Legal/accounting requirements remain subject to review before production.

## Initial index plan

Representative candidates include:

- Unique canonical product slug and variant SKU
- `(categoryId, status, createdAt, _id)` and `(status, createdAt, _id)`
- Unique public order reference
- Unique `order_contacts.orderId`
- HMAC-only `(phoneLookupHmac, createdAt)` and `(emailLookupHmac, createdAt)`
- Unique order tracking token hash lookup
- `(fulfillmentState, createdAt, _id)` and `(state, expiresAt)`
- Unique `(variantId, locationCode)` inventory balances
- `(state, createdAt)` outbox work
- Unique `(provider, eventId)` webhook deduplication

## Phase 3 foundation verification record

- Server-only validation helpers cover unsafe object keys, strict pagination, ObjectIds, normalized Bangladesh phones, safe integers, minor-unit money, UTC timestamps, and bounded URL parameters.
- Calendar-based order contact retention is implemented in UTC for ordinary and return/rejection closure classes.
- A server-only MongoDB database client and domain-specific catalog repositories use fixed query operators, explicit public projections, allowlisted writes, bounded reads, and deterministic cursors.
- Product/category/variant indexes and DTO isolation tests are in place.
- Request JSON and multipart bodies are streamed through a bounded reader before parsing.

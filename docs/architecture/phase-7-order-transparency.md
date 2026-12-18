# Phase 7: Order Transactions and Idempotency

## Status

Implementation complete. Automated verification passes; live replica-set and
Turnstile verification remain pending a reachable transaction-capable MongoDB
deployment and provider credentials.

Phase 7 implements the server-authoritative order transaction and its
operational invariants. Phase 8 owns the final customer checkout page,
tracking endpoint UX, and customer-facing privacy/confirmation behavior.

## Scope

- Strict checkout and idempotency contracts.
- Refresh cart and variant/product snapshots from MongoDB.
- Recalculate coupons and delivery fees on the server.
- Create an inventory reservation and order atomically.
- Store protected guest contact data separately from order snapshots.
- HMAC keyed idempotency records with bounded raw-data storage.
- Insert an transactional outbox event in the order commit.
- Implement staff order state transitions and COD states.
- Preserve immutable product/variant names and poisha prices in order lines.
- Retry only known transient transaction conflicts within a bounded deadline.

## Explicit decisions

- The payment method is COD only. The payment state starts as `pending`;
  fulfilled collection is a later operational update.
- The default inventory location is `MAIN`.
- No online payment provider call or courier call occurs in the transaction.
- CAPTCHA is an external server-side check completed before MongoDB session
  creation. Cloudflare Turnstile is the initial provider contract. Missing or
  malformed provider configuration fails closed in production.
- Checkout is guest-only for this phase. The public order reference is not a
  secret. The per-order tracking token is generated now but Phase 8 owns the
  final confirmation/tracking interface.
- Store only a SHA-256 hash of the tracking token; never log or persist the raw
  token.
- Store only normalized phone HMAC and normalized email HMAC for lookup.
  Exact raw contact values remain in the restricted `orderContacts` document.
- Phone syntax accepts `01[3-9]\d{8}` (11 digits) and normalizes to
  `+8801[3-9]\d{8}`. This is syntax validation, not ownership verification.
- Email is syntactically validated and must end in `@gmail.com` exactly.
- Maximum 20 order lines and 1,000 units per line.
- Idempotency key length is 8–128 characters using letters, digits, `.`, `_`,
  `:`, or `-`.
- The idempotency fingerprint is HMAC-SHA256 over canonicalized request data
  using `ORDER_IDEMPOTENCY_SECRET`. Never store the raw request or token.
- Idempotency outcomes retain public order reference and status for 24 hours
  initially. Retention is explicit rather than an indefinite lookup row.
- Public order references use 128 bits of cryptographic randomness encoded as
  lowercase alphanumeric with no sequential business identifier.

## Transaction invariant

Use a bounded MongoDB transaction on a replica-set or Atlas deployment:

1. Validate request structure and idempotency key.
2. Verify CAPTCHA outside the transaction.
3. Verify cart and idempotency fingerprint.
4. Re-read active product/variant and price fields.
5. Recalculate coupon eligibility and total.
6. Recalculate delivery fee.
7. Atomically verify stock balances and add the pending reservation.
8. Insert the immutable order snapshot and contact reference.
9. Insert coupon redemption/usage and idempotency outcome.
10. Insert the outbox event.
11. Commit once.

No external network, queue, email, SMS, or MongoDB retry loop call occurs
inside the transaction. The outbox publisher outside the transaction uses
at-least-once delivery and idempotent event consumers.

If the commit fails, no order, contact, reservation, coupon usage, or
idempotency completion remains. If a transient conflict occurs, retry only
the bounded operation at most a configured deadline.

## Idempotency

The compound unique scope is `(scope, operation, key)`. Checkout scope uses the
opaque cart key. Anonymous contact values are not identity and must not create
customer authorization scope.

Conditional insert wins a concurrent first request. Other concurrent requests
wait up to a bounded polling deadline for the winning result:

- `processing`: the call polls bounded by deadline and returns `409` after
  timeout.
- `completed`: verify fingerprint and return the stored order result.
- mismatched fingerprint: return `409`.
- expired outcome: treat only after a separate cleanup policy.

Concurrent transactions that retry use the same operation key and fingerprint
but must not perform duplicate reservation or movement writes.

## Order records

`orders` embeds at most 20 immutable line snapshots:

- product ID/name/slug
- variant ID/SKU/attributes
- quantity
- authoritative unit price
- line discount allocation
- line subtotal

It also stores public/internal references, contact ID, coupon ID/code snapshot,
delivery zone snapshot, delivery fee, subtotal, discount, total, COD payment
state, fulfillment state, risk state, timestamps, and schema version.

`orderContacts` stores restricted name, normalized phone, email, district,
address, optional note, lookup HMACs, retention, and order reference.

`orderTracking` stores order ID, SHA-256 token hash, revoked status, expiry,
and rotation metadata.

## Coupon boundary

The transaction atomically increments limited coupon usage and inserts one
redemption document. It reuses the idempotency key for duplicate protection.
No coupon counters are decremented by an aborted order.

The public cart apply behavior is a preview only and does not reserve or redeem
coupon usage. Eligibility and quotas are revalidated by the order transaction.

## Stock boundary

Cart/variant quantity limits are revalidated before reservation. The
transaction atomically:

- verifies the active variant and authoritative catalog price
- verifies available stock at `MAIN`
- increments `reserved`
- inserts a pending `stockReservations` record
- inserts append-only inventory movement entries
- writes the same operation through the idempotency outcome

Stock commit/release is a separate idempotent reservation transition. A
confirmed order may commit its pending reservation. Cancelled/rejected orders
release it. Expired reservations are released by the existing worker.

The reservation and order must be committed together. If the transaction cannot
commit, the stock reservation and order disappear together.

## State transitions

Support explicit states:

```text
Pending confirmation
  -> Confirmed
  -> Processing
  -> Assigned
  -> In transit
  -> Out for delivery
  -> Delivered

Pending or Confirmed -> Cancelled
Pending confirmation -> Rejected

Delivered -> Return requested -> Return approved -> Returned -> Refunded
```

Staff transitions require the existing order permissions and independently
validate prior state. Rejection/cancellation writes an audit event and releases
the pending reservation in the same transaction. Confirmation can commit the
reservation only once and only if it is still pending and unexpired.

## COD lifecycle

- payment state starts `pending`
- courier collection events are append-only
- collected COD sets `collected` only once
- returned COD sets `returned`
- fulfillment and payment states remain separate
- staff reports and reconciliation can reference COD events

## APIs

- `POST /api/checkout` creates the transaction-backed COD order.
- `POST /api/admin/orders/[id]/transition` changes fulfillment or payment state.
- `GET /api/admin/orders/[id]` returns staff order and minimal restricted data.
- `GET /api/admin/orders` provides bounded cursor-paginated queue listing.

Phase 8 may add public tracking routes and a checkout page; it must reuse these
contracts rather than create a second order transaction.

## Verification

Unit tests:

- strict schemas and unknown-key rejection
- phone/email normalization
- price, coupon, delivery, and total arithmetic
- fingerprint canonicalization and mismatch
- state transition matrix and COD transition matrix
- HMAC and tracking token behavior

Repository/integration tests:

- final-stock concurrent checkout leaves exactly one order
- repeated idempotency keys return the winning order
- mismatched fingerprint conflicts
- transaction abort leaves stock, coupon, contact, order, and outbox absent
- cancellation/rejection releases stock once
- duplicate state transitions cannot apply twice
- order snapshots remain stable after product edits
- bounded transient transaction conflict retry

Release gates:

- 88 existing tests plus new Phase 7 tests pass
- typecheck, lint, formatting, dependency audit, and build pass
- MongoDB replica-set URI integration suite passes
- live CAPTCHA provider verification passes if production uses Turnstile
- no secret or raw tracking token appears in logs or public DTOs

## Acceptance criteria

- Concurrent final-stock checkout creates exactly one order.
- Repeated idempotency keys do not create duplicate orders.
- Clients cannot alter prices or delivery charges.
- Invalid state transitions are rejected.
- Transaction failure rolls back stock and order records.
- Existing order snapshots survive product edits.
- Transaction conflicts retry only within a bounded deadline.
- External calls occur outside the transaction.

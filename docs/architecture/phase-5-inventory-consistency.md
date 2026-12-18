# Phase 5 Inventory Consistency

## Status

Implementation complete. Automated verification passes; transactional
integration verification remains pending a reachable replica-set or Atlas
MongoDB.

Phase 5 follows the Phase 4 catalog API and implements authoritative stock
balances, an append-only inventory ledger, and recoverable stock reservations.
It does not include cart, coupon, checkout, or order creation; those belong to
later roadmap phases.

## Goals

- Track stock by product variant and stable inventory location.
- Keep balances correct under concurrent receiving, adjustments, reservation,
  release, commitment, return, and disposal operations.
- Preserve an auditable, append-only record of every stock movement.
- Make reservation operations idempotent and recover reservations after worker
  failures.
- Keep inventory mutations permission-protected and out of public catalog APIs.

## Readiness gates

- Verify Phase 4 product and variant indexes and CRUD against a disposable
  MongoDB test database.
- Use a MongoDB replica set or compatible Atlas deployment for integration
  tests: inventory balance changes and movement records must commit atomically.
  A standalone MongoDB server is insufficient for transaction verification.
- Confirm variant identifiers and SKU uniqueness are the inventory identity
  boundary. Inventory belongs to variants, not product documents.
- The default location is `MAIN` / `Main Warehouse`; bootstrap creates no stock.
- Reservations expire after 15 minutes, with a maximum of 20 lines and 1,000
  units per line.
- Second-person approval is not required initially. Receive and adjustment
  operations require the appropriate permission, reason, idempotency key, actor
  attribution, and audit event.

## Domain invariants

- Maintain one balance document per `(variantId, locationCode)`.
- `onHand` includes reserved and damaged units. `reserved` and `damaged` are
  subsets of `onHand`; calculate `available = onHand - reserved - damaged`.
- Never persist or independently mutate an `available` counter.
- A committed sale decreases both `onHand` and `reserved`; a damaged return
  increases both `onHand` and `damaged`; disposal decreases both `onHand` and
  `damaged`.
- Quantities are positive bounded integers for movements. Balances must remain
  safe non-negative integers and satisfy `reserved + damaged <= onHand`.
- Inventory history is append-only. Correct mistakes with compensating
  movements rather than editing or deleting prior movements.
- Every balance mutation and its movement record are written in one MongoDB
  transaction. No network calls or external work occur inside that transaction.
- Public catalog and product mutation APIs never accept or return stock values.

## Data model and indexes

### Inventory locations

Store stable location codes, display names, active/archive
status, and timestamps. Do not encode the only location as an implicit
application default. Location deletion is not allowed after balances or
movements reference it; inactive locations remain available for historical
records.

### Inventory balances

Store `variantId`, `locationCode`, `onHand`, `reserved`, `damaged`,
`schemaVersion`, and created/updated timestamps. Use a unique compound index
on `(variantId, locationCode)`. Apply bounded projections and fixed query
filters in repository methods.

### Inventory movements

Store product and variant references, location, movement type, signed deltas to
`onHand`, `reserved`, and `damaged`, operation ID and entry index,
before/after balance snapshots, reason, actor, correlation ID, and timestamp.
Movement documents are insert-only. Add a unique index for
the operation ID/entry pair and indexes for `(variantId, locationCode,
createdAt)` and location/time audit queries.

Movement types include opening balance, stock received, manual adjustment,
stock reserved, reservation released, sale committed, sale cancelled,
saleable return, damaged return, damage/quarantine, disposal, and inter-location
transfer. A transfer records both location effects atomically and links the
paired movements with one correlation ID.

### Stock reservations

Store reservation identity, a bounded set of variant/location/quantity lines,
state (`pending`, `committed`, `released`, or `expired`), expiry, unique
operation key, and correlation metadata. Use a unique operation-key index and
an index on `(state, expiresAt)` for recovery. Keep reservation records separate
from balances and movements.

## Implementation sequence

1. **Contracts and pure rules**
   - Add strict schemas for location creation/archive, stock receive/adjust,
     inventory queries, and reservation input.
   - Centralize quantity bounds, balance invariants, movement types, and legal
     reservation state transitions.
   - Reject unknown keys, client-supplied actors/timestamps/balances, and raw
     MongoDB operators.
2. **Persistence and initialization**
   - Add server-only inventory repositories and explicit DTOs.
   - Create indexes idempotently and seed the agreed initial location through a
     safe, repeatable bootstrap path.
   - Define an explicit opening-balance workflow; never fabricate stock for
     existing variants.
3. **Ledger-backed stock operations**
   - Implement receive, manual adjustment, damage/disposal, return, and
     inter-location transfer operations.
   - Require reason, actor, correlation ID, and idempotency key.
   - Use conditional balance updates and a transaction to append movements.
   - Return a conflict when an idempotency key is reused for a different
     operation; retries of the same operation must return the original result.
4. **Reservations**
   - Implement reserve, release, commit, and cancellation-release operations
     with conditional state transitions and transactionally coupled balance
     updates and ledger writes.
   - Check available units atomically; do not rely on a prior read as the
     concurrency guard.
   - Keep reservation APIs internal to the server for this phase; connect them
     to cart/checkout only in the relevant later phases.
5. **Expiry recovery and reconciliation**
   - Add a bounded worker that claims expired pending reservations conditionally
     and releases their quantities idempotently.
   - Report failures for retry/monitoring; never mark an unreleased reservation
     successful.
   - Add a read-only reconciliation operation comparing balances with movement
     totals. Report discrepancies and require an audited adjustment; do not
     silently rewrite balances.
6. **Protected administration**
   - Add permission-checked inventory location, balance, movement-history, and
     manual-operation endpoints.
   - Use existing `inventory.read`, `inventory.receive`, `inventory.adjust`,
     and `inventory.audit` permissions.
   - Audit each privileged operation without logging secrets or unnecessary
     personal data. Do not add a public stock endpoint in this phase.
7. **Integration and release verification**
   - Verify against a disposable replica-set MongoDB, including transaction
     aborts, index creation, and retry behavior.
   - Run all existing tests, typecheck, lint, formatting, dependency audit, and
     production build.
   - Set `INVENTORY_INTEGRATION_MONGODB_URI` to a disposable replica-set URI to
     enable `repository.integration.test.ts`; it uses the `ecommerce_test`
     database and removes only records created by its unique test IDs.

## Implemented interfaces

- `POST /api/admin/inventory/locations` creates a location; `GET` lists
  locations. `PATCH /api/admin/inventory/locations/[code]` archives or
  reactivates a location only when archive invariants hold.
- `GET /api/admin/inventory/balances` returns bounded, cursor-paginated balance
  DTOs with calculated availability.
- `GET /api/admin/inventory/movements` returns bounded, cursor-paginated,
  audit-permission-protected movement history.
- `POST /api/admin/inventory/operations` handles opening balance, receive,
  adjustment, quarantine, disposal, returns, and transfer operations. It
  requires `Idempotency-Key` and a reason; operation-specific permissions are
  checked server-side.
- `GET /api/admin/inventory/reconciliation` compares one variant/location
  balance with its ledger. Reconciliation reports `complete: false` when more
  than 10,000 movements would be required; it never repairs data automatically.
- `POST /api/internal/inventory/expire` runs a bounded expiry batch and requires
  an exact Bearer token from `INVENTORY_CRON_SECRET`. Production configuration
  requires this secret; schedule the endpoint with a trusted job runner.
- Run `npm run inventory:bootstrap-default-location` locally to idempotently
  create `MAIN` / `Main Warehouse`. This command never adds inventory.

## Tests and acceptance criteria

- `repository.integration.test.ts` is gated by
  `INVENTORY_INTEGRATION_MONGODB_URI`; it is skipped in the normal test suite
  unless a disposable transaction-capable MongoDB is configured.
- Concurrent reservations against the final available unit result in exactly
  one successful reservation.
- Repeated reserve, release, commit, cancel-release, and expiry attempts do not
  apply stock changes twice.
- A failed transaction leaves neither a balance mutation nor an unmatched
  movement/reservation state transition.
- Reservation expiry is recoverable after worker interruption and does not
  release committed or already released stock.
- `reserved + damaged <= onHand` holds after every accepted operation.
- Transfers debit and credit the two locations atomically with paired ledger
  entries.
- Movement history cannot be updated or deleted through application APIs.
- Manual adjustments require inventory permission, reason, actor attribution,
  audit event, and unique operation key.
- Reconciliation detects missing, duplicated, or inconsistent movements without
  automatically changing stock.
- Public product/category DTOs and endpoints expose no inventory balances.
- Repository and route tests cover unauthorized access, malformed inputs,
  duplicate operation keys, stale state, insufficient stock, transaction
  failures, and retry behavior.

## Operational follow-up

- Enter actual opening quantities only through the audited
  `opening_balance` operation after physically verifying stock.
- Configure `INVENTORY_CRON_SECRET` as a random secret of at least 32 characters
  in production and schedule the expiry endpoint.
- Verify indexes, transaction rollback, concurrent final-unit reservations,
  and expiry recovery against a disposable replica-set MongoDB before declaring
  Phase 5 fully verified.

Cart, coupon, checkout, order commitment, returns workflow, and customer-facing
availability indicators remain out of scope until their corresponding roadmap
phases define their ownership and contracts.

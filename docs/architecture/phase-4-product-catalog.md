# Phase 4 Product, Category, and Image Management

## Status and prerequisite

Phase 4 implementation is underway. The first deliverable is API-first; administration and storefront pages are not included in this phase's current implementation. Product and category repositories use the server-only, validation, and repository conventions established in the Phase 3 foundation.

## Goals

- Provide a safe public product catalog and permission-protected staff management.
- Keep public product data separate from cost, supplier, and other administrative data.
- Model variants independently from inventory balances.
- Prevent category cycles and unsafe category deletion.
- Accept only verified, bounded raster images through isolated managed storage.
- Make search filters, sort order, pagination, and cache invalidation server-controlled.

## Implementation sequence

### 0. Readiness gate

- Phase 3 server-only database access, validation conventions, domain repository boundaries, and tests are implemented.
- Product category parent links are immutable after creation; because every new category has a new identifier and may only point to an existing category, cycles cannot be introduced through the supported API.
- Cloudinary is the managed image provider. Configure `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` only in server runtime secrets.
- Upload limits: 900 KB input, 20 million decoded pixels, 6,000 maximum source dimension, 2,048 maximum output dimension, 1.5 MB maximum processed output, and eight images per product.
- Variants are optional and stored in their own collection.
- Public catalog APIs currently return `private, no-store`; mutation handlers also invalidate the affected catalog paths for any future explicitly reviewed page/data cache.

### 1. Product and variant contracts

- Define strict create, update, list, and detail schemas with unknown-key rejection.
- Normalize canonical slugs and SKUs before uniqueness checks.
- Store BDT prices as safe integer poisha; explicitly validate currency and sale-price relationships.
- Keep variant identity/attributes and price overrides separate from stock.
- Define stored documents, public DTOs, and staff DTOs independently; never serialize database documents directly.
- Define bounded image references and SEO fields; reject client-supplied supplier cost, stock, role, audit, and timestamp fields.

### 2. Category domain

- Define strict category DTOs and domain repository operations.
- Validate parent existence and reject self-parenting and descendant cycles.
- Prevent deletion while active products or child categories reference the category.
- Require explicit reassignment or archival, with permission checks and audit events.
- Test concurrent parent changes so cycle prevention is not only a UI-level check.

### 3. Persistence and indexes

- Add explicit server-only product, variant, and category repositories after Phase 3 conventions are ready.
- Define schema-level allowlists and repository-owned filters/updates.
- Create unique indexes for canonical product slug and variant SKU; add only justified catalog listing indexes.
- Handle duplicate-key conflicts as safe domain errors rather than leaking database details.
- Add bounded timeouts, projections, and deterministic cursor pagination.

### 4. Protected management operations

- Require `product.create`, `product.read`, `product.update`, or `product.delete` independently on every protected handler/action.
- Validate request bodies and referenced category/variant identifiers on the server.
- Use explicit field allowlists for updates; never spread request bodies into MongoDB writes.
- Audit price, status, category, and image-reference changes without logging customer or provider secrets.
- Invalidate/revalidate the exact affected public product and category cache keys only after successful persistence.
- Keep public read DTOs limited to active public catalog fields.

### 5. Image ingestion and lifecycle

- Accept JPEG, PNG, and WebP only; reject SVG and mismatched declared type/signature.
- Enforce byte size, decoded dimensions, total pixel count, and per-product image count before processing.
- Decode and re-encode through a maintained image processor; do not serve untrusted originals from executable application storage.
- Use random provider object keys and server-controlled, short-lived signed upload authorization.
- Verify upload ownership, object key, type, size, and dimensions server-side before attaching an image to a product.
- Keep provider credentials server-only; define orphan cleanup and replacement/deletion behavior.
- Enable provider malware scanning where available and document the residual risk if unavailable.

### 6. Public catalog search

- Enforce minimum query length, maximum query length, bounded page size, and fixed sort/filter allowlists.
- Construct search filters exclusively from validated fields; never accept raw MongoDB operators or regular expressions.
- Use an indexed text/controlled-field strategy initially; defer Atlas Search and typo tolerance.
- Rate-limit search at the trusted edge or shared backend boundary.
- Verify public cache invalidation after product status, price, category, and image changes.

## Verification plan

- Unit tests: normalization, strict schemas, price invariants, DTO field minimization, image metadata limits, and search bounds.
- Repository tests: duplicate slug/SKU handling, allowed update fields, projections, cursor determinism, and database failure behavior.
- Category tests: missing parent, self-parent, multi-level cycle, active-product delete, reassignment, and concurrent updates.
- Route tests: unauthenticated/forbidden calls, malformed and mass-assignment payloads, and direct API requests.
- Upload tests: forged MIME, signature mismatch, SVG, oversized file, excessive dimensions, invalid ownership, and orphan cleanup.
- Integration checks: index creation against a disposable MongoDB, public/admin DTO separation, audit behavior, and cache invalidation.
- Release gate: `npm test`, `npm run typecheck`, `npm run lint`, `npm run format:check`, and production build all pass.

## Acceptance criteria

- Category cycles and unsafe deletions are prevented under concurrent requests.
- Product and variant identifiers are unique and duplicate errors are handled safely.
- Public responses cannot expose administrative or internal fields.
- Only explicitly allowed fields can be created or changed by each operation.
- Upload bypasses, spoofed file metadata, oversized payloads, and unverified objects fail closed.
- Search cannot become a raw MongoDB query and is bounded in work and output.
- Successful catalog mutations invalidate the relevant public cache entries.
- All staff operations enforce server-side permissions and produce the required safe audit events.

## Decisions still required

- Configure and verify Cloudinary credentials, transformations, and provider account policy before live upload smoke tests.
- Decide on a CDN/public cache policy only when storefront caching is introduced; do not remove `private, no-store` by default.
- A future category-reparent operation requires an explicit transaction/locking design and concurrency tests; no reparent route is exposed now.

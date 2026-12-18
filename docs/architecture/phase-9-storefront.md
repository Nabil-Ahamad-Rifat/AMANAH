# Phase 9: Storefront

## Status

Implementation complete for API-first storefront routes. Automated verification
passes; live browser, MongoDB, Cloudinary, CAPTCHA, and crawl/index checks
remain external until deployment credentials and production data are configured.

Phase 9 makes the existing public catalog, cart, checkout, and tracking APIs
usable as a responsive Next.js storefront. It does not implement the Phase 10
returns workflow or administrative pages.

## Scope

- Homepage
- Category listing
- Product search/listing
- Product detail and variants
- Shopping cart
- Checkout and order confirmation
- Public order tracking
- Loading, empty, unavailable, and error states
- SEO metadata, canonical URLs, Open Graph, sitemap, and product structured data
- Mobile and desktop layouts
- Public cache review

## Prerequisites

- Phase 4 public catalog APIs and public variants remain server-authoritative.
- Phase 6 public cart and delivery APIs remain server-authoritative.
- Phase 7 checkout transaction and order APIs remain server-authoritative.
- Phase 8 checkout/tracking pages provide the initial sensitive flows.
- MongoDB, Cloudinary, SMTP, CAPTCHA, and inventory live verification are
  explicit operational prerequisites rather than code-complete substitutes.

## Rendering decisions

- Use Server Components for page data, metadata, and initial HTML.
- Use Client Components only for interactive forms, cart mutations, CAPTCHA,
  tracking submission, and small search/filter controls.
- Do not duplicate catalog repository logic in React components.
- Fetch through server-only repository functions or existing Route Handlers,
  not through browser-controlled URL secrets.
- Keep public catalog and checkout data DTO-shaped.
- Never pass database documents, cost fields, stock counts, coupons, contact
  records, audit records, or tracking tokens into ordinary page props.
- Preserve `private, no-store` for cart, checkout, confirmation, and tracking
  because these routes contain or may reveal customer state.
- Public product/category pages may use only an explicitly reviewed cache policy.

## Routes

### Public storefront

- `/` homepage
- `/categories`
- `/categories/[slug]` category listing
- `/products`
- `/search`
- `/products/[slug]`
- `/cart`
- `/checkout`
- `/order/confirmation/[publicReference]` or an equivalent no-referrer page
- `/tracking`

The confirmation route must not include the tracking token in the URL or
referrer. It may receive confirmation state from the server or a one-time
short-lived restricted session.

The homepage is server-rendered and may show only reviewed featured or latest
active product lists. It must not create an implicit stock or coupon endpoint.

### Internal route boundaries

- Product/category routes use public catalog APIs/repositories.
- Cart routes use `/api/cart` and `/api/delivery-zones`.
- Checkout uses `POST /api/checkout` with the cart cookie and idempotency key.
- Tracking uses `/api/tracking/session` and `/api/tracking/order`.
- Return request UI remains deferred to Phase 10.

## Homepage

The homepage should include:

- concise brand/header and navigation
- active category navigation
- latest or featured active products
- search entry
- clear cart and checkout entry points
- responsive mobile navigation
- explicit loading and empty states

Do not show draft, archived, unavailable, or private products.

## Catalog listings

Listing components must support:

- category filter
- search query
- newest/price sort
- cursor pagination
- fixed page-size limit
- canonicalized URL search parameters
- unavailable variant state
- empty search and no-category states

Search input should be submitted or debounced with a bounded delay. Every
search request remains server-validated and rate-limited.

Display the variant-effective authoritative price:

- product sale price or variant override according to existing catalog rules
- integer poisha rendering as BDT with a clearly documented currency formatting
- no raw administrative cost or stock value

## Product detail

Product detail should include:

- public name, description, brand, images, category, and variants
- variant attribute selection
- effective price
- add-to-cart quantity and variant validation
- unavailable/archived state
- image dimensions and safe responsive image delivery
- accurate `Metadata` and JSON-LD
- canonical link to `/products/[slug]`
- no index/follow for unavailable or private variants

Variant selection must not submit a price or stock value. It sends only variant
ID and quantity to `/api/cart`.

## Cart page

The cart page is a Client Component shell around server-validated cart data:

- render server-authoritative line snapshots and totals
- mutate quantity/add/remove/clear through protected public cart routes
- refresh and show removed variants or changed prices
- coupon attach/detach errors
- delivery quote after district/area selection
- checkout handoff
- no client-submitted price, discount, stock, or delivery fee
- no checkout until the cart exists and is non-empty

The page must clearly surface price-change results before checkout and provide
a review step at checkout.

## Checkout page

The existing `/checkout` page is a Phase 8 implementation; Phase 9 may improve
presentation and integrate cart/delivery review but must preserve:

- strict `checkoutSchema`
- Bangladesh phone syntax and Gmail-domain validation
- COD confirmation
- Turnstile verification
- opaque cart cookie
- explicit `Idempotency-Key`
- no submitted totals or delivery charge
- server-side confirmation and repeat behavior

Use a separate confirmation page or confirmation component that:

- shows public reference and transaction status
- shows tracking token only once
- uses no-referrer and no-store
- does not put token or internal ID in the URL
- has no third-party scripts or analytics

## Tracking page

The existing `/tracking` flow is maintained. Phase 9 may improve rendering but
must not return or display:

- full phone or email
- address
- internal order ID
- coupon or inventory details
- raw tracking token after confirmation

Tracking data remains minimized and rate-limited.

## SEO

Every public product/category page requires:

- unique title and description
- canonical URL
- Open Graph title/description/image
- `robots` rules for active versus unavailable documents
- JSON-LD `Product` only for accurate public fields
- no JSON-LD stock/coupon/contact values
- no private tracking or checkout metadata

Sitemap output:

- active public products
- active public categories
- stable static public pages
- no checkout, tracking, cart, confirmation, admin, auth, or private endpoints

The sitemap must use canonical HTTPS production origin and bounded URL counts.

## Cache policy

Initial implementation should not introduce public cache for customer state.

Public catalog cache may be enabled only after:

- stable explicit cache policy
- exact invalidation from catalog mutations
- cache-key fields contain no PII or customer-specific state
- product unavailable/archived content is excluded
- private/no-store remains on cart, checkout, confirmation, and tracking

Search response caching is not a prerequisite and can remain disabled.

## Accessibility and responsive behavior

- semantic headings and landmarks
- keyboard-operable menus, variants, cart actions, and forms
- visible focus states
- accessible form labels and errors
- text contrast and 44px mobile targets
- responsive one/two/three/four-column layouts
- no layout shift for product images
- loading and error content announced to assistive technology

## Error and unavailable states

Handle:

- catalog not found
- category unavailable
- archived variant
- removed cart line
- changed price
- coupon invalid or quota exhausted
- delivery zone unavailable
- checkout cart conflict
- CAPTCHA failure
- tracking denied
- network and server failure

Errors must be user-readable and must not disclose internal IDs, database
details, provider secrets, contact data, or stock counts.

## Image and performance

- use Next.js image rendering only for verified public Cloudinary/local URLs
- add width/height and bounded crop/quality
- lazy-load below-the-fold products
- eager-load the first hero/LCP only
- avoid unbounded product arrays and nested payloads
- use cursor pagination and server filtering
- minimize Client Component boundaries
- avoid third-party scripts outside Turnstile and disable tracking scripts on
  confirmation/tracking pages

## Implementation sequence

1. **Storefront foundations**
   - Replace placeholder homepage.
   - Add shared navigation, footer, containers, and public route loading.
   - Define Server/Client Component boundaries.
2. **Catalog pages**
   - Implement category listing and paginated product list/search.
   - Implement product detail and variant selection.
   - Add loading, not-found, and unavailable states.
3. **Cart and delivery UI**
   - Implement `/cart`.
   - Connect quantity, removal, refresh, coupon, and delivery quote routes.
   - Surface price and availability changes without exposing stock.
4. **Checkout confirmation**
   - Improve `/checkout` presentation and cart/delivery review.
   - Add one-time confirmation display and no-referrer behavior.
   - Reuse the existing checkout idempotency transaction.
5. **SEO and metadata**
   - Add dynamic product/category metadata.
   - Add canonical URLs and Open Graph.
   - Add sitemap and accurate JSON-LD.
6. **Polish and performance**
   - Responsive styles, loading states, image dimensions, keyboard behavior.
   - Confirm public/private cache separation.
7. **Browser and quality verification**
   - Mobile/desktop Playwright tests if the project adds the Playwright tooling.
   - Run unit tests, typecheck, lint, formatting, and production build.

## Test plan

- Server-rendered route tests for active and unavailable products.
- Search/category/sort/cursor tests.
- Product metadata and canonical/robots/JSON-LD tests.
- Sitemap tests for private-route exclusions.
- Cart UI/repository route tests for line limits and server totals.
- Checkout browser tests for validation, CAPTCHA, idempotency, and retry.
- Tracking browser tests for wrong token, wrong reference, and session expiry.
- Accessibility checks for keyboard, labels, focus, and color contrast.
- Mobile and desktop visual smoke tests.
- Public cache test proving checkout/tracking/cart responses remain private.
- Third-party script test proving no tracking/analytics leak on sensitive pages.

## Acceptance criteria

- Core shopping flows work on mobile and desktop.
- Public pages are crawlable and correctly indexed.
- Canonical URLs and metadata match active public data.
- Sitemap contains no private or unavailable routes/products.
- Public product structured data contains only accurate public fields.
- Private cart, checkout, confirmation, and tracking responses are not public-cached.
- Loading and error states are clear.
- Unavailable variants and removed cart lines are handled safely.
- No client submits price, discount, stock, or delivery charge.
- Server Components are used by default and Client Components are minimized.
- Existing quality checks and production build pass.

import { listProducts, type ProductDto } from "@/lib/catalog/product";
import Link from "next/link";

function formatPrice(priceMinor: number): string {
  return new Intl.NumberFormat("en-BD", {
    style: "currency",
    currency: "BDT",
  }).format(priceMinor / 100);
}

export default async function Home() {
  let products: ProductDto[] = [];
  let catalogUnavailable = false;
  try {
    products = await listProducts({ includeUnpublished: false });
  } catch (error) {
    catalogUnavailable = true;
    console.error("Could not load storefront products.", error);
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-7xl px-6 py-12 text-foreground">
      <section className="space-y-4">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-zinc-500">
          Bangladesh
        </p>
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
          E-Commerce Platform
        </h1>
        <p className="max-w-xl text-lg leading-8 text-zinc-600 dark:text-zinc-400">
          Browse products, track your orders, or sign in to the protected staff
          workspace.
        </p>
        <div className="flex flex-wrap gap-3">
          <a
            className="inline-flex rounded bg-zinc-950 px-5 py-3 font-medium text-white hover:bg-zinc-800"
            href="/auth/sign-in?audience=customer"
          >
            Customer sign in
          </a>
          <a
            className="inline-flex rounded border px-5 py-3 font-medium hover:bg-zinc-50"
            href="/auth/sign-in?audience=staff"
          >
            Staff sign in
          </a>
        </div>
      </section>
      <section className="mt-14" aria-labelledby="catalog-heading">
        <h2 id="catalog-heading" className="text-2xl font-semibold">
          Products
        </h2>
        {catalogUnavailable ? (
          <p className="mt-4 rounded border border-amber-300 bg-amber-50 p-4 text-sm">
            The product catalog is temporarily unavailable. Please try again
            later.
          </p>
        ) : products.length ? (
          <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((product) => (
              <Link
                className="rounded-xl border p-5 transition hover:bg-zinc-50"
                href={`/products/${encodeURIComponent(product.slug)}`}
                key={product.id}
              >
                <p className="text-xs font-mono text-zinc-500">{product.sku}</p>
                <h3 className="mt-2 text-lg font-semibold">{product.name}</h3>
                <p className="mt-2 text-sm text-zinc-600">
                  {product.shortDescription}
                </p>
                <p className="mt-4 font-medium">
                  {formatPrice(product.salePriceMinor ?? product.priceMinor)}
                  {product.salePriceMinor !== undefined ? (
                    <span className="ml-2 text-sm text-zinc-500 line-through">
                      {formatPrice(product.priceMinor)}
                    </span>
                  ) : null}
                </p>
              </Link>
            ))}
          </div>
        ) : (
          <p className="mt-4 rounded border border-dashed p-6 text-sm text-zinc-600">
            No published products yet.
          </p>
        )}
      </section>
    </main>
  );
}

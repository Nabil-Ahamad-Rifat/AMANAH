import Link from "next/link";
import { ProductCard } from "@/components/store/ProductCard";
import {
  listPublicCategories,
  listPublicProducts,
} from "@/lib/catalog/repository";
import { getServerEnvironment } from "@/lib/server/environment";

export default async function Home() {
  const environment = getServerEnvironment();
  const [products, categories] = await Promise.all([
    listPublicProducts({
      sort: "newest",
      limit: 8,
      cursorSecret: environment.BETTER_AUTH_SECRET,
    }),
    listPublicCategories(),
  ]);
  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <section className="rounded-xl bg-zinc-950 px-6 py-12 text-white sm:px-10">
        <p className="text-sm font-medium uppercase tracking-[0.2em] text-zinc-500">
          Bangladesh
        </p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight">AMANAH</h1>
        <p className="mt-4 max-w-xl text-lg text-zinc-300">
          A secure, server-validated shopping experience for Bangladesh.
        </p>
        <Link
          className="mt-6 inline-block rounded bg-white px-5 py-3 font-medium text-zinc-950"
          href="/products"
        >
          Shop products
        </Link>
      </section>
      {categories.length > 0 ? (
        <section className="mt-10">
          <h2 className="text-2xl font-semibold">Categories</h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {categories.map((category) => (
              <Link
                className="rounded-full border px-4 py-2 text-sm"
                key={category.id}
                href={`/categories/${category.slug}`}
              >
                {category.name}
              </Link>
            ))}
          </div>
        </section>
      ) : null}
      <section className="mt-10">
        <div className="flex items-end justify-between">
          <h2 className="text-2xl font-semibold">Latest products</h2>
          <Link className="text-sm underline" href="/products">
            View all
          </Link>
        </div>
        {products.items.length ? (
          <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {products.items.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        ) : (
          <p className="mt-5 text-zinc-600">No active products yet.</p>
        )}
      </section>
    </main>
  );
}

import Link from "next/link";
import type { Metadata } from "next";
import { ProductCard } from "@/components/store/ProductCard";
import { catalogQuerySchema } from "@/lib/catalog/schemas";
import {
  listPublicCategories,
  listPublicProducts,
} from "@/lib/catalog/repository";
import { getServerEnvironment } from "@/lib/server/environment";

export const metadata: Metadata = {
  title: "Products",
  description: "Browse active products from AMANAH.",
};

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  const normalized = Object.fromEntries(
    Object.entries(raw).map(([key, value]) => [
      key,
      Array.isArray(value) ? value[0] : value,
    ]),
  );
  const parsed = catalogQuerySchema.safeParse(normalized);
  if (!parsed.success) {
    return (
      <main className="mx-auto max-w-6xl px-4 py-10">
        <h1 className="text-3xl font-semibold">Invalid search</h1>
      </main>
    );
  }
  const environment = getServerEnvironment();
  const [result, categories] = await Promise.all([
    listPublicProducts({
      query: parsed.data.q,
      categoryId: parsed.data.categoryId,
      sort: parsed.data.sort,
      limit: parsed.data.limit,
      cursor: parsed.data.cursor,
      cursorSecret: environment.BETTER_AUTH_SECRET,
    }),
    listPublicCategories(),
  ]);
  const nextHref = result.nextCursor
    ? `/products?${new URLSearchParams({
        ...(parsed.data.q ? { q: parsed.data.q } : {}),
        ...(parsed.data.categoryId
          ? { categoryId: parsed.data.categoryId }
          : {}),
        sort: parsed.data.sort,
        limit: String(parsed.data.limit),
        cursor: result.nextCursor,
      }).toString()}`
    : null;
  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-semibold">Products</h1>
      <form
        className="mt-5 grid gap-3 rounded border p-4 sm:grid-cols-[1fr_220px_180px]"
        action="/products"
        role="search"
      >
        <input
          className="border p-2"
          name="q"
          defaultValue={parsed.data.q}
          minLength={2}
          maxLength={100}
          placeholder="Search products"
        />
        <select
          className="border p-2"
          name="categoryId"
          defaultValue={parsed.data.categoryId ?? ""}
        >
          <option value="">All categories</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
        <select
          className="border p-2"
          name="sort"
          defaultValue={parsed.data.sort}
        >
          <option value="newest">Newest</option>
          <option value="price_asc">Price: low to high</option>
          <option value="price_desc">Price: high to low</option>
        </select>
        <button
          className="rounded bg-zinc-950 px-4 py-2 text-white sm:col-start-3"
          type="submit"
        >
          Search
        </button>
      </form>
      {result.items.length ? (
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {result.items.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      ) : (
        <p className="mt-8 text-zinc-600">No matching products.</p>
      )}
      {nextHref ? (
        <Link
          className="mt-8 inline-block rounded border px-4 py-2"
          href={nextHref}
        >
          Next page
        </Link>
      ) : null}
    </main>
  );
}

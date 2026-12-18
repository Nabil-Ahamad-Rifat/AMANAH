import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductCard } from "@/components/store/ProductCard";
import {
  getPublicCategoryBySlug,
  listPublicProducts,
} from "@/lib/catalog/repository";
import { getServerEnvironment } from "@/lib/server/environment";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const category = await getPublicCategoryBySlug(slug);
  if (!category)
    return {
      title: "Category unavailable",
      robots: { index: false, follow: false },
    };
  return {
    title: category.name,
    description: `Browse ${category.name} products from AMANAH.`,
    alternates: { canonical: `/categories/${category.slug}` },
  };
}

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const category = await getPublicCategoryBySlug(slug);
  if (!category) notFound();
  const environment = getServerEnvironment();
  const result = await listPublicProducts({
    categoryId: category.id,
    sort: "newest",
    limit: 50,
    cursorSecret: environment.BETTER_AUTH_SECRET,
  });
  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-semibold">{category.name}</h1>
      {result.items.length ? (
        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {result.items.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      ) : (
        <p className="mt-8 text-zinc-600">
          No active products in this category.
        </p>
      )}
    </main>
  );
}

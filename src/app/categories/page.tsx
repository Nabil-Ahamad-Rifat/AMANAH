import type { Metadata } from "next";
import Link from "next/link";
import { listPublicCategories } from "@/lib/catalog/repository";

export const metadata: Metadata = {
  title: "Categories",
  description: "Browse AMANAH product categories.",
};

export default async function CategoriesPage() {
  const categories = await listPublicCategories();
  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-semibold">Categories</h1>
      {categories.length ? (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((category) => (
            <Link
              className="rounded border p-5 hover:border-zinc-950"
              key={category.id}
              href={`/categories/${category.slug}`}
            >
              <h2 className="text-lg font-semibold">{category.name}</h2>
            </Link>
          ))}
        </div>
      ) : (
        <p className="mt-6 text-zinc-600">No categories available.</p>
      )}
    </main>
  );
}

import { notFound } from "next/navigation";
import Link from "next/link";
import { getProductBySlug, listProducts } from "@/lib/catalog/product";

type ProductPageProps = {
  params: Promise<{ slug: string }>;
};

function formatPrice(priceMinor: number): string {
  return new Intl.NumberFormat("en-BD", {
    style: "currency",
    currency: "BDT",
  }).format(priceMinor / 100);
}

export async function generateMetadata({ params }: ProductPageProps) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  return product
    ? {
        title: product.seoTitle ?? product.name,
        description: product.seoDescription ?? product.shortDescription,
      }
    : { title: "Product not found | AMANAH" };
}

export default async function ProductPage({ params }: ProductPageProps) {
  const { slug } = await params;
  let product = await getProductBySlug(slug);
  if (!product) {
    const legacyProducts = await listProducts({ includeUnpublished: false });
    product = legacyProducts.find((item) => item.slug === slug) ?? null;
  }
  if (!product) notFound();

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <Link className="text-sm text-zinc-600 hover:underline" href="/">
        ← All products
      </Link>
      <article className="mt-5 grid gap-8 md:grid-cols-[1.2fr_0.8fr]">
        <section>
          <p className="font-mono text-xs text-zinc-500">{product.sku}</p>
          <h1 className="mt-2 text-3xl font-semibold">{product.name}</h1>
          <p className="mt-3 text-lg text-zinc-600">
            {product.shortDescription}
          </p>
          <div className="prose prose-zinc mt-8 max-w-none">
            <h2 className="text-xl font-semibold">Overview</h2>
            <p className="mt-2 whitespace-pre-wrap text-zinc-700">
              {product.details.overview}
            </p>
            {product.details.features.length ? (
              <>
                <h2 className="mt-6 text-xl font-semibold">Key features</h2>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-zinc-700">
                  {product.details.features.map((feature) => (
                    <li key={feature}>{feature}</li>
                  ))}
                </ul>
              </>
            ) : null}
            {product.details.specifications.length ? (
              <>
                <h2 className="mt-6 text-xl font-semibold">Specifications</h2>
                <dl className="mt-2 divide-y rounded border">
                  {product.details.specifications.map((specification) => (
                    <div
                      className="grid gap-1 px-3 py-2 sm:grid-cols-2"
                      key={`${specification.name}-${specification.value}`}
                    >
                      <dt className="font-medium">{specification.name}</dt>
                      <dd className="text-zinc-600">{specification.value}</dd>
                    </div>
                  ))}
                </dl>
              </>
            ) : null}
            {product.details.packageContents.length ? (
              <>
                <h2 className="mt-6 text-xl font-semibold">Package contents</h2>
                <ul className="mt-2 list-disc pl-5 text-zinc-700">
                  {product.details.packageContents.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </>
            ) : null}
            {product.details.careInstructions ? (
              <>
                <h2 className="mt-6 text-xl font-semibold">
                  Care instructions
                </h2>
                <p className="mt-2 whitespace-pre-wrap text-zinc-700">
                  {product.details.careInstructions}
                </p>
              </>
            ) : null}
          </div>
        </section>
        <aside className="h-fit rounded-xl border p-5">
          {product.brand ? (
            <p className="text-sm text-zinc-500">Brand: {product.brand}</p>
          ) : null}
          {product.category ? (
            <p className="mt-1 text-sm text-zinc-500">
              Category: {product.category}
            </p>
          ) : null}
          <p className="mt-5 text-2xl font-semibold">
            {formatPrice(product.salePriceMinor ?? product.priceMinor)}
          </p>
          {product.salePriceMinor !== undefined ? (
            <p className="mt-1 text-sm text-zinc-500 line-through">
              {formatPrice(product.priceMinor)}
            </p>
          ) : null}
          <p className="mt-4 text-sm text-zinc-600">
            Online checkout and inventory availability will be enabled after
            delivery and stock policies are configured.
          </p>
        </aside>
      </article>
    </main>
  );
}

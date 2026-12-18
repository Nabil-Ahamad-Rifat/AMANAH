import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Image from "next/image";
import {
  getActiveProductIdBySlug,
  getPublicProductBySlug,
  listProductVariants,
} from "@/lib/catalog/repository";
import { formatBdt } from "@/components/store/ProductCard";
import { VariantPurchase } from "@/components/store/VariantPurchase";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = await getPublicProductBySlug(slug);
  if (!product) {
    return {
      title: "Product unavailable",
      robots: { index: false, follow: false },
    };
  }
  const image = product.images[0]?.url;
  return {
    title: product.seo?.title ?? product.name,
    description:
      product.seo?.description ??
      product.shortDescription ??
      product.description ??
      undefined,
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: {
      title: product.seo?.title ?? product.name,
      description: product.seo?.description ?? product.shortDescription,
      ...(image ? { images: [{ url: image }] } : {}),
      type: "website",
    },
  };
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const product = await getPublicProductBySlug(slug);
  if (!product) notFound();
  const productId = await getActiveProductIdBySlug(slug);
  const variants = productId ? await listProductVariants(productId) : [];
  const image = product.images[0];
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.shortDescription ?? product.description,
    sku: variants[0]?.sku,
    brand: product.brand
      ? { "@type": "Brand", name: product.brand }
      : undefined,
    image: product.images.map((item) => item.url),
    offers: {
      "@type": "Offer",
      priceCurrency: "BDT",
      price: (product.price / 100).toFixed(2),
    },
  };
  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
      <div className="grid gap-8 lg:grid-cols-2">
        <div className="relative aspect-square overflow-hidden rounded-lg bg-zinc-100">
          {image ? (
            <Image
              src={image.url}
              alt={image.alt || product.name}
              fill
              sizes="(max-width: 1024px) 100vw, 50vw"
              className="object-cover"
              priority
            />
          ) : (
            <div className="flex h-full items-center justify-center text-zinc-500">
              No image available
            </div>
          )}
        </div>
        <div>
          <p className="text-sm uppercase tracking-widest text-zinc-500">
            {product.brand ?? "Product"}
          </p>
          <h1 className="mt-2 text-4xl font-semibold">{product.name}</h1>
          <p className="mt-4 text-2xl font-medium">
            {formatBdt(product.price)}
          </p>
          {product.description ? (
            <p className="mt-6 whitespace-pre-wrap leading-7 text-zinc-700">
              {product.description}
            </p>
          ) : null}
          <VariantPurchase
            variants={variants.map((variant) => ({
              id: variant.id,
              sku: variant.sku,
              attributes: variant.attributes,
              price: variant.priceOverride,
            }))}
            basePrice={product.price}
          />
        </div>
      </div>
    </main>
  );
}

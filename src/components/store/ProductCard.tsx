import Image from "next/image";
import Link from "next/link";
import type { PublicProductDto } from "@/lib/catalog/repository";

export function formatBdt(amount: number): string {
  return new Intl.NumberFormat("en-BD", {
    style: "currency",
    currency: "BDT",
    maximumFractionDigits: 2,
  }).format(amount / 100);
}

export function ProductCard({ product }: { product: PublicProductDto }) {
  const image = product.images[0];
  return (
    <article className="overflow-hidden rounded-lg border border-zinc-200 bg-white">
      <Link
        className="block"
        href={`/products/${encodeURIComponent(product.slug)}`}
        aria-label={`View ${product.name}`}
      >
        <div className="relative aspect-[4/3] bg-zinc-100">
          {image ? (
            <Image
              src={image.url}
              alt={image.alt || product.name}
              fill
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
              className="object-cover"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-zinc-500">
              No image
            </div>
          )}
        </div>
        <div className="space-y-2 p-4">
          <h2 className="line-clamp-2 font-semibold">{product.name}</h2>
          {product.shortDescription ? (
            <p className="line-clamp-2 text-sm text-zinc-600">
              {product.shortDescription}
            </p>
          ) : null}
          <p className="font-medium">{formatBdt(product.price)}</p>
        </div>
      </Link>
    </article>
  );
}

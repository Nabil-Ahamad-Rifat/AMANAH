import type { MetadataRoute } from "next";
import {
  listPublicCategories,
  listPublicProducts,
} from "@/lib/catalog/repository";
import { getServerEnvironment } from "@/lib/server/environment";

export const dynamic = "force-dynamic";
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const environment = getServerEnvironment();
  const origin = environment.APP_ORIGIN;
  const staticPages: MetadataRoute.Sitemap = [
    { url: origin, changeFrequency: "daily", priority: 1 },
    { url: `${origin}/products`, changeFrequency: "daily", priority: 0.9 },
    { url: `${origin}/categories`, changeFrequency: "weekly", priority: 0.8 },
  ];
  try {
    const [categories, products] = await Promise.all([
      listPublicCategories(),
      listPublicProducts({
        sort: "newest",
        limit: 50,
        cursorSecret: environment.BETTER_AUTH_SECRET,
      }),
    ]);
    return [
      ...staticPages,
      ...categories.map((category) => ({
        url: `${origin}/categories/${category.slug}`,
        changeFrequency: "weekly" as const,
        priority: 0.7,
      })),
      ...products.items.map((product) => ({
        url: `${origin}/products/${product.slug}`,
        changeFrequency: "weekly" as const,
        priority: 0.8,
      })),
    ];
  } catch {
    return staticPages;
  }
}

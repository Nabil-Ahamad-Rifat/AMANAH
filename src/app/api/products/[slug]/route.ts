import { slugSchema } from "@/lib/catalog/schemas";
import { jsonResponse } from "@/lib/catalog/http";
import { getPublicProductBySlug } from "@/lib/catalog/repository";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug: rawSlug } = await context.params;
  const slug = slugSchema.safeParse(rawSlug);
  if (!slug.success) return jsonResponse({ error: "not_found" }, 404);
  const product = await getPublicProductBySlug(slug.data);
  return product
    ? jsonResponse({ product })
    : jsonResponse({ error: "not_found" }, 404);
}

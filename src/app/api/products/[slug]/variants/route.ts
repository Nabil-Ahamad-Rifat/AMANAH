import { jsonResponse } from "@/lib/catalog/http";
import { slugSchema } from "@/lib/catalog/schemas";
import {
  getActiveProductIdBySlug,
  listProductVariants,
} from "@/lib/catalog/repository";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug: rawSlug } = await context.params;
  const parsedSlug = slugSchema.safeParse(rawSlug);
  if (!parsedSlug.success) return jsonResponse({ error: "not_found" }, 404);
  const productId = await getActiveProductIdBySlug(parsedSlug.data);
  if (!productId) return jsonResponse({ error: "not_found" }, 404);
  const variants = await listProductVariants(productId);
  return jsonResponse({
    variants: variants.map(({ id, attributes, priceOverride }) => ({
      id,
      attributes: {
        ...(attributes.size ? { size: attributes.size } : {}),
        ...(attributes.color ? { color: attributes.color } : {}),
        ...(attributes.storage ? { storage: attributes.storage } : {}),
        ...(attributes.weight ? { weight: attributes.weight } : {}),
      },
      ...(priceOverride !== undefined ? { price: priceOverride } : {}),
    })),
  });
}

import { revalidatePath } from "next/cache";
import { authorize } from "@/lib/auth/authorization";
import {
  catalogErrorResponse,
  invalidJsonResponse,
  jsonResponse,
  parseJsonRequest,
} from "@/lib/catalog/http";
import { variantUpdateSchema } from "@/lib/catalog/schemas";
import { updateProductVariant } from "@/lib/catalog/repository";
import { objectIdSchema } from "@/lib/server/validation";
import { logSecurityEvent } from "@/lib/server/security-audit";

type RouteContext = {
  params: Promise<{ id: string; variantId: string }>;
};

export async function PATCH(request: Request, context: RouteContext) {
  const authorization = await authorize("product.update");
  if (!authorization.authorized) {
    return jsonResponse(
      { error: authorization.reason },
      authorization.reason === "unauthenticated" ? 401 : 403,
    );
  }
  const { id: rawProductId, variantId: rawVariantId } = await context.params;
  const productId = objectIdSchema.safeParse(rawProductId);
  const variantId = objectIdSchema.safeParse(rawVariantId);
  if (!productId.success || !variantId.success) {
    return jsonResponse({ error: "not_found" }, 404);
  }
  const body = await parseJsonRequest(request);
  if (!body.ok) return invalidJsonResponse(body);
  const parsed = variantUpdateSchema.safeParse(body.value);
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);
  try {
    const variant = await updateProductVariant(
      productId.data,
      variantId.data,
      parsed.data,
    );
    logSecurityEvent(
      parsed.data.status === "archived"
        ? "variant_archived"
        : "variant_updated",
      {
        actorId: authorization.userId,
        targetId: variant.id,
      },
    );
    revalidatePath("/api/products");
    revalidatePath("/api/products/[slug]/variants", "page");
    return jsonResponse({ variant });
  } catch (error) {
    const mapped = catalogErrorResponse(error);
    if (mapped) return mapped;
    throw error;
  }
}

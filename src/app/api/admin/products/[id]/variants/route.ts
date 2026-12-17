import { revalidatePath } from "next/cache";
import { authorize } from "@/lib/auth/authorization";
import {
  catalogErrorResponse,
  invalidJsonResponse,
  jsonResponse,
  parseJsonRequest,
} from "@/lib/catalog/http";
import { variantCreateSchema } from "@/lib/catalog/schemas";
import {
  createProductVariant,
  listProductVariants,
} from "@/lib/catalog/repository";
import { objectIdSchema } from "@/lib/server/validation";
import { logSecurityEvent } from "@/lib/server/security-audit";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  const authorization = await authorize("product.read");
  if (!authorization.authorized) {
    return jsonResponse(
      { error: authorization.reason },
      authorization.reason === "unauthenticated" ? 401 : 403,
    );
  }
  const { id: rawId } = await context.params;
  const parsedId = objectIdSchema.safeParse(rawId);
  if (!parsedId.success) return jsonResponse({ error: "not_found" }, 404);
  try {
    const variants = await listProductVariants(parsedId.data, true);
    return jsonResponse({ variants });
  } catch (error) {
    const mapped = catalogErrorResponse(error);
    if (mapped) return mapped;
    throw error;
  }
}

export async function POST(request: Request, context: RouteContext) {
  const authorization = await authorize("product.update");
  if (!authorization.authorized) {
    return jsonResponse(
      { error: authorization.reason },
      authorization.reason === "unauthenticated" ? 401 : 403,
    );
  }
  const { id: rawId } = await context.params;
  const parsedId = objectIdSchema.safeParse(rawId);
  if (!parsedId.success) return jsonResponse({ error: "not_found" }, 404);
  const body = await parseJsonRequest(request);
  if (!body.ok) return invalidJsonResponse(body);
  const parsedBody = variantCreateSchema.safeParse(body.value);
  if (!parsedBody.success) {
    return jsonResponse({ error: "invalid_request" }, 400);
  }
  try {
    const variant = await createProductVariant(parsedId.data, parsedBody.data);
    logSecurityEvent("variant_created", {
      actorId: authorization.userId,
      targetId: variant.id,
    });
    revalidatePath("/api/products");
    revalidatePath("/api/products/[slug]/variants", "page");
    return jsonResponse({ variant }, 201);
  } catch (error) {
    const mapped = catalogErrorResponse(error);
    if (mapped) return mapped;
    throw error;
  }
}

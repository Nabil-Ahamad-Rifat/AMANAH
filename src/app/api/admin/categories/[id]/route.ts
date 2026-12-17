import { revalidatePath } from "next/cache";
import { authorize } from "@/lib/auth/authorization";
import {
  catalogErrorResponse,
  invalidJsonResponse,
  jsonResponse,
  parseJsonRequest,
} from "@/lib/catalog/http";
import { categoryUpdateSchema } from "@/lib/catalog/schemas";
import { CatalogError, updateCategory } from "@/lib/catalog/repository";
import { objectIdSchema } from "@/lib/server/validation";
import { logSecurityEvent } from "@/lib/server/security-audit";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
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
  const parsedBody = categoryUpdateSchema.safeParse(body.value);
  if (!parsedBody.success) {
    return jsonResponse({ error: "invalid_request" }, 400);
  }
  try {
    const category = await updateCategory(parsedId.data, parsedBody.data);
    logSecurityEvent(
      parsedBody.data.status === "archived"
        ? "category_archived"
        : "category_updated",
      {
        actorId: authorization.userId,
        targetId: parsedId.data,
      },
    );
    revalidatePath("/api/categories");
    revalidatePath("/api/products");
    return jsonResponse({ category });
  } catch (error) {
    if (error instanceof CatalogError) {
      const mapped = catalogErrorResponse(error);
      if (mapped) return mapped;
    }
    throw error;
  }
}

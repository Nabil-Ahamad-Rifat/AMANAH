import { revalidatePath } from "next/cache";
import { authorize } from "@/lib/auth/authorization";
import { objectIdSchema } from "@/lib/server/validation";
import { productUpdateSchema } from "@/lib/catalog/schemas";
import {
  archiveProduct,
  CatalogError,
  getStaffProduct,
  updateProduct,
} from "@/lib/catalog/repository";
import {
  catalogErrorResponse,
  invalidJsonResponse,
  jsonResponse,
  parseJsonRequest,
} from "@/lib/catalog/http";
import { logSecurityEvent } from "@/lib/server/security-audit";

type RouteContext = { params: Promise<{ id: string }> };

function parseId(id: string): string | null {
  const parsed = objectIdSchema.safeParse(id);
  return parsed.success ? parsed.data : null;
}

export async function GET(_request: Request, context: RouteContext) {
  const authorization = await authorize("product.read");
  if (!authorization.authorized) {
    return jsonResponse(
      { error: authorization.reason },
      authorization.reason === "unauthenticated" ? 401 : 403,
    );
  }
  const { id: rawId } = await context.params;
  const id = parseId(rawId);
  if (!id) return jsonResponse({ error: "not_found" }, 404);
  const product = await getStaffProduct(id);
  return product
    ? jsonResponse({ product })
    : jsonResponse({ error: "not_found" }, 404);
}

export async function PATCH(request: Request, context: RouteContext) {
  const authorization = await authorize("product.update");
  if (!authorization.authorized) {
    return jsonResponse(
      { error: authorization.reason },
      authorization.reason === "unauthenticated" ? 401 : 403,
    );
  }
  const { id: rawId } = await context.params;
  const id = parseId(rawId);
  if (!id) return jsonResponse({ error: "not_found" }, 404);
  const body = await parseJsonRequest(request);
  if (!body.ok) return invalidJsonResponse(body);
  const parsed = productUpdateSchema.safeParse(body.value);
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);
  try {
    const previous = await getStaffProduct(id);
    if (!previous) return jsonResponse({ error: "not_found" }, 404);
    const product = await updateProduct(id, parsed.data);
    logSecurityEvent("product_updated", {
      actorId: authorization.userId,
      targetId: id,
    });
    revalidatePath("/api/products");
    revalidatePath(`/api/products/${previous.slug}`);
    revalidatePath(`/api/products/${product.slug}`);
    return jsonResponse({ product });
  } catch (error) {
    const mapped = catalogErrorResponse(error);
    if (mapped) return mapped;
    throw error;
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  const authorization = await authorize("product.delete");
  if (!authorization.authorized) {
    return jsonResponse(
      { error: authorization.reason },
      authorization.reason === "unauthenticated" ? 401 : 403,
    );
  }
  const { id: rawId } = await context.params;
  const id = parseId(rawId);
  if (!id) return jsonResponse({ error: "not_found" }, 404);
  try {
    const product = await getStaffProduct(id);
    if (!product) return jsonResponse({ error: "not_found" }, 404);
    await archiveProduct(id);
    logSecurityEvent("product_archived", {
      actorId: authorization.userId,
      targetId: id,
    });
    revalidatePath("/api/products");
    revalidatePath(`/api/products/${product.slug}`);
    return jsonResponse({ status: "archived" });
  } catch (error) {
    if (error instanceof CatalogError) {
      const mapped = catalogErrorResponse(error);
      if (mapped) return mapped;
    }
    throw error;
  }
}

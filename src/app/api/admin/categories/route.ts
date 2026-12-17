import { revalidatePath } from "next/cache";
import { authorize } from "@/lib/auth/authorization";
import { categoryCreateSchema } from "@/lib/catalog/schemas";
import {
  catalogErrorResponse,
  invalidJsonResponse,
  jsonResponse,
  parseJsonRequest,
} from "@/lib/catalog/http";
import { createCategory, listStaffCategories } from "@/lib/catalog/repository";
import { logSecurityEvent } from "@/lib/server/security-audit";

export async function GET() {
  const authorization = await authorize("product.read");
  if (!authorization.authorized) {
    return jsonResponse(
      { error: authorization.reason },
      authorization.reason === "unauthenticated" ? 401 : 403,
    );
  }
  const categories = await listStaffCategories();
  return jsonResponse({ categories });
}

export async function POST(request: Request) {
  const authorization = await authorize("product.create");
  if (!authorization.authorized) {
    return jsonResponse(
      { error: authorization.reason },
      authorization.reason === "unauthenticated" ? 401 : 403,
    );
  }
  const body = await parseJsonRequest(request);
  if (!body.ok) return invalidJsonResponse(body);
  const parsed = categoryCreateSchema.safeParse(body.value);
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);
  try {
    const category = await createCategory(parsed.data);
    logSecurityEvent("category_created", {
      actorId: authorization.userId,
      targetId: category.id,
    });
    revalidatePath("/api/categories");
    revalidatePath("/api/products");
    return jsonResponse({ category }, 201);
  } catch (error) {
    const mapped = catalogErrorResponse(error);
    if (mapped) return mapped;
    throw error;
  }
}

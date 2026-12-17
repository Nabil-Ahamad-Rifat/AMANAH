import { revalidatePath } from "next/cache";
import { authorize } from "@/lib/auth/authorization";
import {
  productCreateSchema,
  staffProductListQuerySchema,
} from "@/lib/catalog/schemas";
import {
  catalogErrorResponse,
  getQueryInput,
  invalidJsonResponse,
  jsonResponse,
  parseJsonRequest,
} from "@/lib/catalog/http";
import { createProduct, listStaffProducts } from "@/lib/catalog/repository";
import { logSecurityEvent } from "@/lib/server/security-audit";

export async function GET(request: Request) {
  const authorization = await authorize("product.read");
  if (!authorization.authorized) {
    return jsonResponse(
      { error: authorization.reason },
      authorization.reason === "unauthenticated" ? 401 : 403,
    );
  }
  let raw: Record<string, string>;
  try {
    raw = Object.fromEntries(getQueryInput(request).entries());
  } catch {
    return jsonResponse({ error: "invalid_request" }, 400);
  }
  const parsed = staffProductListQuerySchema.safeParse(raw);
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);
  const products = await listStaffProducts(parsed.data);
  return jsonResponse(products);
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
  const parsed = productCreateSchema.safeParse(body.value);
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);
  try {
    const product = await createProduct(parsed.data);
    logSecurityEvent("product_created", {
      actorId: authorization.userId,
      targetId: product.id,
    });
    revalidatePath("/api/products");
    return jsonResponse({ product }, 201);
  } catch (error) {
    const mapped = catalogErrorResponse(error);
    if (mapped) return mapped;
    throw error;
  }
}

import { getServerEnvironment } from "@/lib/server/environment";
import { catalogQuerySchema } from "@/lib/catalog/schemas";
import {
  catalogErrorResponse,
  getQueryInput,
  jsonResponse,
} from "@/lib/catalog/http";
import { listPublicProducts } from "@/lib/catalog/repository";
import { isCatalogSearchAllowed } from "@/lib/catalog/search-rate-limit";

export async function GET(request: Request) {
  let query: ReturnType<typeof catalogQuerySchema.parse>;
  try {
    const raw = Object.fromEntries(getQueryInput(request).entries());
    query = catalogQuerySchema.parse(raw);
  } catch (error) {
    const mapped = catalogErrorResponse(error);
    if (mapped) return mapped;
    return jsonResponse({ error: "invalid_request" }, 400);
  }
  if (query.q && !(await isCatalogSearchAllowed(request))) {
    return jsonResponse({ error: "rate_limited" }, 429);
  }
  const result = await listPublicProducts({
    query: query.q,
    categoryId: query.categoryId,
    sort: query.sort,
    limit: query.limit,
    cursor: query.cursor,
    cursorSecret: getServerEnvironment().BETTER_AUTH_SECRET,
  });
  return jsonResponse(result);
}

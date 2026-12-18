import { authorize } from "@/lib/auth/authorization";
import {
  getQueryInput,
  inventoryErrorResponse,
  jsonResponse,
} from "@/lib/catalog/http";
import { inventoryListQuerySchema } from "@/lib/inventory/contracts";
import { listInventoryMovements } from "@/lib/inventory/repository";

export async function GET(request: Request) {
  const authorization = await authorize("inventory.audit");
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
  const parsed = inventoryListQuerySchema.safeParse(raw);
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);
  try {
    return jsonResponse(await listInventoryMovements(parsed.data));
  } catch (error) {
    const mapped = inventoryErrorResponse(error);
    if (mapped) return mapped;
    throw error;
  }
}

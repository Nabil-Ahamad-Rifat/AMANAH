import { authorize } from "@/lib/auth/authorization";
import { getQueryInput, jsonResponse } from "@/lib/catalog/http";
import { inventoryReconciliationQuerySchema } from "@/lib/inventory/contracts";
import { reconcileInventoryBalance } from "@/lib/inventory/repository";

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
  const parsed = inventoryReconciliationQuerySchema.safeParse(raw);
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);
  return jsonResponse(await reconcileInventoryBalance(parsed.data));
}

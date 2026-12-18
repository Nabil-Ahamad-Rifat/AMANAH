import { authorize } from "@/lib/auth/authorization";
import {
  invalidJsonResponse,
  inventoryErrorResponse,
  jsonResponse,
  parseJsonRequest,
} from "@/lib/catalog/http";
import {
  inventoryLocationCodeSchema,
  inventoryLocationStatusSchema,
} from "@/lib/inventory/contracts";
import { setInventoryLocationStatus } from "@/lib/inventory/repository";
import { logSecurityEvent } from "@/lib/server/security-audit";

type RouteContext = { params: Promise<{ code: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const authorization = await authorize("inventory.adjust");
  if (!authorization.authorized) {
    return jsonResponse(
      { error: authorization.reason },
      authorization.reason === "unauthenticated" ? 401 : 403,
    );
  }
  const { code: rawCode } = await context.params;
  const code = inventoryLocationCodeSchema.safeParse(rawCode);
  if (!code.success) return jsonResponse({ error: "not_found" }, 404);
  const body = await parseJsonRequest(request);
  if (!body.ok) return invalidJsonResponse(body);
  const parsed = inventoryLocationStatusSchema.safeParse(body.value);
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);
  try {
    const location = await setInventoryLocationStatus(
      code.data,
      parsed.data.status,
    );
    logSecurityEvent("inventory_location_updated", {
      actorId: authorization.userId,
      targetId: location.code,
    });
    return jsonResponse({ location });
  } catch (error) {
    const mapped = inventoryErrorResponse(error);
    if (mapped) return mapped;
    throw error;
  }
}

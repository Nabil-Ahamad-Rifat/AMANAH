import { authorize } from "@/lib/auth/authorization";
import {
  jsonResponse,
  parseJsonRequest,
  invalidJsonResponse,
  inventoryErrorResponse,
} from "@/lib/catalog/http";
import { inventoryLocationCreateSchema } from "@/lib/inventory/contracts";
import {
  createInventoryLocation,
  listInventoryLocations,
} from "@/lib/inventory/repository";
import { logSecurityEvent } from "@/lib/server/security-audit";

export async function GET() {
  const authorization = await authorize("inventory.read");
  if (!authorization.authorized) {
    return jsonResponse(
      { error: authorization.reason },
      authorization.reason === "unauthenticated" ? 401 : 403,
    );
  }
  const locations = await listInventoryLocations();
  return jsonResponse({ locations });
}

export async function POST(request: Request) {
  const authorization = await authorize("inventory.adjust");
  if (!authorization.authorized) {
    return jsonResponse(
      { error: authorization.reason },
      authorization.reason === "unauthenticated" ? 401 : 403,
    );
  }
  const body = await parseJsonRequest(request);
  if (!body.ok) return invalidJsonResponse(body);
  const parsed = inventoryLocationCreateSchema.safeParse(body.value);
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);
  try {
    const location = await createInventoryLocation(parsed.data);
    logSecurityEvent("inventory_location_created", {
      actorId: authorization.userId,
      targetId: location.code,
    });
    return jsonResponse({ location }, 201);
  } catch (error) {
    const mapped = inventoryErrorResponse(error);
    if (mapped) return mapped;
    throw error;
  }
}

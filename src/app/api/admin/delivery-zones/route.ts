import { authorize } from "@/lib/auth/authorization";
import {
  parseJsonRequest,
  jsonResponse,
  invalidJsonResponse,
} from "@/lib/catalog/http";
import { deliveryZoneCreateSchema } from "@/lib/cart/contracts";
import {
  CartError,
  createDeliveryZone,
  listDeliveryZones,
} from "@/lib/cart/repository";
import { logSecurityEvent } from "@/lib/server/security-audit";

export async function GET() {
  const authorization = await authorize("delivery.manage");
  if (!authorization.authorized) {
    return jsonResponse(
      { error: authorization.reason },
      authorization.reason === "unauthenticated" ? 401 : 403,
    );
  }
  return jsonResponse({ items: await listDeliveryZones() });
}

export async function POST(request: Request) {
  const authorization = await authorize("delivery.manage");
  if (!authorization.authorized) {
    return jsonResponse(
      { error: authorization.reason },
      authorization.reason === "unauthenticated" ? 401 : 403,
    );
  }
  const raw = await parseJsonRequest(request);
  if (!raw.ok) return invalidJsonResponse(raw);
  const parsed = deliveryZoneCreateSchema.safeParse(raw.value);
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);
  try {
    const result = await createDeliveryZone(parsed.data);
    logSecurityEvent("delivery_zone_created", {
      actorId: authorization.userId,
      permission: "delivery.manage",
      targetId: result.id,
    });
    return jsonResponse(result, 201);
  } catch (error) {
    if (error instanceof CartError)
      return jsonResponse({ error: error.code }, 409);
    throw error;
  }
}

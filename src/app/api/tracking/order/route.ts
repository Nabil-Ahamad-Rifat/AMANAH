import { jsonResponse } from "@/lib/catalog/http";
import { getServerEnvironment } from "@/lib/server/environment";
import {
  getPublicTracking,
  verifyTrackingSessionCookie,
} from "@/lib/orders/tracking";

export async function GET(request: Request) {
  const cookieHeader = request.headers.get("cookie");
  const cookiePair = cookieHeader
    ?.split(";")
    .map((value) => value.trim())
    .find((value) => value.startsWith("amanah_tracking="));
  if (!cookiePair)
    return jsonResponse({ error: "tracking_session_required" }, 401);
  const environment = getServerEnvironment();
  if (!environment.ORDER_IDEMPOTENCY_SECRET)
    return jsonResponse({ error: "server_misconfigured" }, 500);
  const verified = verifyTrackingSessionCookie(
    cookiePair.slice("amanah_tracking=".length),
    environment.ORDER_IDEMPOTENCY_SECRET,
  );
  if (!verified)
    return jsonResponse({ error: "tracking_session_invalid" }, 401);
  const tracking = await getPublicTracking(
    verified.publicReference,
    verified.orderId,
  );
  if (!tracking) return jsonResponse({ error: "not_found" }, 404);
  return jsonResponse(tracking);
}

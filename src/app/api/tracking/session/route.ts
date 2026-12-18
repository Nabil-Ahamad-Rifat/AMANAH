import {
  invalidJsonResponse,
  jsonResponse,
  parseJsonRequest,
} from "@/lib/catalog/http";
import { consumeAbuseLimit } from "@/lib/security/distributed-rate-limit";
import { getServerEnvironment } from "@/lib/server/environment";
import {
  exchangeTrackingToken,
  createTrackingSessionCookie,
  trackingCookieHeader,
} from "@/lib/orders/tracking";
import { z } from "zod";
import { logSecurityEvent } from "@/lib/server/security-audit";

const sessionSchema = z
  .object({
    publicReference: z.string().trim().min(16).max(64),
    trackingToken: z.string().trim().min(32).max(128),
  })
  .strict();

export async function POST(request: Request) {
  const raw = await parseJsonRequest(request);
  if (!raw.ok) return invalidJsonResponse(raw);
  const parsed = sessionSchema.safeParse(raw.value);
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const limit = await consumeAbuseLimit({
    key: `tracking-ip:${ip}`,
    limit: 20,
    windowSeconds: 15 * 60,
  });
  if (!limit.allowed) return jsonResponse({ error: "rate_limited" }, 429);
  const exchanged = await exchangeTrackingToken(parsed.data);
  if (!exchanged) {
    logSecurityEvent("tracking_lookup_denied", {});
    return jsonResponse({ error: "tracking_denied" }, 404);
  }
  const environment = getServerEnvironment();
  if (!environment.ORDER_IDEMPOTENCY_SECRET)
    return jsonResponse({ error: "server_misconfigured" }, 500);
  const cookie = createTrackingSessionCookie({
    publicReference: parsed.data.publicReference,
    orderId: exchanged.orderId,
    secret: environment.ORDER_IDEMPOTENCY_SECRET,
  });
  const response = jsonResponse({ ok: true });
  response.headers.set("Set-Cookie", trackingCookieHeader(cookie));
  logSecurityEvent("tracking_session_created", {
    targetId: exchanged.orderId,
  });
  return response;
}

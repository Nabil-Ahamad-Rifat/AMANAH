import { authorize } from "@/lib/auth/authorization";
import { jsonResponse } from "@/lib/catalog/http";
import { getServerEnvironment } from "@/lib/server/environment";
import { hashLookupSecret } from "@/lib/orders/policy";
import { getAppDatabase } from "@/lib/server/db/database";
import { logSecurityEvent } from "@/lib/server/security-audit";

export async function GET(request: Request) {
  const authorization = await authorize("order.read");
  if (!authorization.authorized) {
    return jsonResponse(
      { error: authorization.reason },
      authorization.reason === "unauthenticated" ? 401 : 403,
    );
  }
  const url = new URL(request.url);
  const phone = url.searchParams.get("phone");
  const email = url.searchParams.get("email");
  if ((!phone && !email) || (phone && email))
    return jsonResponse({ error: "invalid_request" }, 400);
  const environment = getServerEnvironment();
  if (!environment.ORDER_IDEMPOTENCY_SECRET)
    return jsonResponse({ error: "server_misconfigured" }, 500);
  const db = await getAppDatabase();
  const field = phone ? "phoneLookupHmac" : "emailLookupHmac";
  const value = phone ?? email ?? "";
  const hmac = hashLookupSecret(environment.ORDER_IDEMPOTENCY_SECRET, value);
  const contacts = await db
    .collection<{
      orderId: import("mongodb").ObjectId;
      retentionUntil: Date;
      createdAt: Date;
    }>("orderContacts")
    .find(
      { [field]: hmac },
      { projection: { orderId: 1, retentionUntil: 1, createdAt: 1 } },
    )
    .sort({ createdAt: -1 })
    .limit(50)
    .toArray();
  logSecurityEvent("order_contact_lookup", {
    actorId: authorization.userId,
    permission: "order.read",
  });
  return jsonResponse({
    items: contacts.map((contact) => ({
      orderId: contact.orderId.toHexString(),
      possibleMatch: true,
      createdAt: contact.createdAt.toISOString(),
      retentionUntil: contact.retentionUntil.toISOString(),
    })),
  });
}

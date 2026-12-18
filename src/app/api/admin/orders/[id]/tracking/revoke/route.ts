import { authorize } from "@/lib/auth/authorization";
import { jsonResponse } from "@/lib/catalog/http";
import { getAppDatabase } from "@/lib/server/db/database";
import { logSecurityEvent } from "@/lib/server/security-audit";
import { ObjectId } from "mongodb";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const authorization = await authorize("order.update_status");
  if (!authorization.authorized) {
    return jsonResponse(
      { error: authorization.reason },
      authorization.reason === "unauthenticated" ? 401 : 403,
    );
  }
  const { id } = await context.params;
  if (!ObjectId.isValid(id))
    return jsonResponse({ error: "invalid_request" }, 400);
  const db = await getAppDatabase();
  const result = await db
    .collection("orderTracking")
    .updateOne(
      { orderId: new ObjectId(id), revoked: false },
      { $set: { revoked: true, revokedAt: new Date() } },
    );
  if (result.matchedCount === 0)
    return jsonResponse({ error: "not_found" }, 404);
  logSecurityEvent("tracking_token_revoked", {
    actorId: authorization.userId,
    permission: "order.update_status",
    targetId: id,
  });
  return jsonResponse({ id, revoked: true });
}

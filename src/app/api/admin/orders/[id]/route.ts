import { authorize } from "@/lib/auth/authorization";
import { jsonResponse } from "@/lib/catalog/http";
import { getAppDatabase } from "@/lib/server/db/database";
import { ObjectId } from "mongodb";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const authorization = await authorize("order.read");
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
  const order = await db
    .collection("orders")
    .findOne({ _id: new ObjectId(id) });
  if (!order) return jsonResponse({ error: "not_found" }, 404);
  return jsonResponse({
    id: order._id.toHexString(),
    publicReference: order.publicReference,
    fulfillmentState: order.fulfillmentState,
    paymentState: order.paymentState,
    subtotal: order.subtotal,
    discount: order.discount,
    deliveryFee: order.deliveryFee,
    total: order.total,
    currency: order.currency,
    delivery: order.delivery,
    paymentMethod: order.paymentMethod,
    createdAt: order.createdAt.toISOString(),
  });
}

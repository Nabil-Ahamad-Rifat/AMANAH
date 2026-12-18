import { authorize } from "@/lib/auth/authorization";
import {
  invalidJsonResponse,
  jsonResponse,
  parseJsonRequest,
} from "@/lib/catalog/http";
import { codEventSchema } from "@/lib/orders/contracts";
import { getAppDatabase } from "@/lib/server/db/database";
import { ObjectId } from "mongodb";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const authorization = await authorize("order.refund");
  if (!authorization.authorized) {
    return jsonResponse(
      { error: authorization.reason },
      authorization.reason === "unauthenticated" ? 401 : 403,
    );
  }
  const { id } = await context.params;
  if (!ObjectId.isValid(id))
    return jsonResponse({ error: "invalid_request" }, 400);
  const raw = await parseJsonRequest(request);
  if (!raw.ok) return invalidJsonResponse(raw);
  const parsed = codEventSchema.safeParse(raw.value);
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);

  const db = await getAppDatabase();
  const orderId = new ObjectId(id);
  const order = await db
    .collection<{
      _id: ObjectId;
      total: number;
      paymentState: "pending" | "collected" | "returned";
    }>("orders")
    .findOne({ _id: orderId });
  if (!order) return jsonResponse({ error: "not_found" }, 404);
  if (
    (parsed.data.state === "collected" && order.paymentState !== "pending") ||
    (parsed.data.state === "returned" && order.paymentState !== "collected")
  )
    return jsonResponse({ error: "invalid_transition" }, 409);
  if (parsed.data.state === "collected" && parsed.data.amount !== order.total)
    return jsonResponse({ error: "invalid_cod_amount" }, 409);

  const now = new Date();
  await db
    .collection("orders")
    .updateOne(
      { _id: orderId, paymentState: order.paymentState },
      { $set: { paymentState: parsed.data.state, updatedAt: now } },
    );
  await db.collection("codEvents").insertOne({
    _id: new ObjectId(),
    orderId,
    state: parsed.data.state,
    amount: parsed.data.amount,
    ...(parsed.data.reference ? { reference: parsed.data.reference } : {}),
    actorId: authorization.userId,
    createdAt: now,
  });
  return jsonResponse({
    id,
    paymentState: parsed.data.state,
  });
}

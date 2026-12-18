import { authorize } from "@/lib/auth/authorization";
import {
  jsonResponse,
  parseJsonRequest,
  invalidJsonResponse,
} from "@/lib/catalog/http";
import { orderTransitionSchema } from "@/lib/orders/contracts";
import { OrderError, transitionOrder } from "@/lib/orders/repository";
import { ObjectId } from "mongodb";

export async function POST(
  request: Request,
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
  const raw = await parseJsonRequest(request);
  if (!raw.ok) return invalidJsonResponse(raw);
  const parsed = orderTransitionSchema.safeParse(raw.value);
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);
  try {
    return jsonResponse(
      await transitionOrder({
        orderId: id,
        state: parsed.data.state,
        reason: parsed.data.reason,
        actorId: authorization.userId,
      }),
    );
  } catch (error) {
    if (error instanceof OrderError)
      return jsonResponse(
        { error: error.code },
        error.code === "not_found"
          ? 404
          : error.code === "invalid_transition"
            ? 409
            : 400,
      );
    throw error;
  }
}

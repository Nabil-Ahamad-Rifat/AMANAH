import { authorize } from "@/lib/auth/authorization";
import { jsonResponse } from "@/lib/catalog/http";
import { orderQuerySchema } from "@/lib/orders/contracts";
import { listOrders } from "@/lib/orders/repository";

export async function GET(request: Request) {
  const authorization = await authorize("order.read");
  if (!authorization.authorized) {
    return jsonResponse(
      { error: authorization.reason },
      authorization.reason === "unauthenticated" ? 401 : 403,
    );
  }
  const raw = Object.fromEntries(new URL(request.url).searchParams.entries());
  const parsed = orderQuerySchema.safeParse(raw);
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);
  return jsonResponse(await listOrders(parsed.data));
}

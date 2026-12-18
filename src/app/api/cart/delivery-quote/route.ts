import {
  parseJsonRequest,
  jsonResponse,
  invalidJsonResponse,
} from "@/lib/catalog/http";
import { deliveryQuoteSchema } from "@/lib/cart/contracts";
import { CartError, getDeliveryQuote } from "@/lib/cart/repository";
import { getCartCookie, isSafeMutation } from "@/lib/cart/http";
import { getServerEnvironment } from "@/lib/server/environment";

export async function POST(request: Request) {
  if (!isSafeMutation(request, getServerEnvironment().APP_ORIGIN))
    return jsonResponse({ error: "invalid_request" }, 400);
  const raw = await parseJsonRequest(request);
  if (!raw.ok) return invalidJsonResponse(raw);
  const parsed = deliveryQuoteSchema.safeParse(raw.value);
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);
  try {
    return jsonResponse(
      await getDeliveryQuote(
        getCartCookie(request),
        parsed.data.districtCode,
        parsed.data.areaCode,
      ),
    );
  } catch (error) {
    if (error instanceof CartError)
      return jsonResponse({ error: error.code }, 400);
    throw error;
  }
}

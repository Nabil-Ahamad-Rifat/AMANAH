import {
  parseJsonRequest,
  jsonResponse,
  invalidJsonResponse,
} from "@/lib/catalog/http";
import { couponAttachSchema } from "@/lib/cart/contracts";
import {
  attachCoupon,
  detachCoupon,
  CartError,
  getOrCreateCart,
} from "@/lib/cart/repository";
import {
  cartCookieHeader,
  getCartCookie,
  isSafeMutation,
} from "@/lib/cart/http";
import { getServerEnvironment } from "@/lib/server/environment";

export async function POST(request: Request) {
  if (!isSafeMutation(request, getServerEnvironment().APP_ORIGIN))
    return jsonResponse({ error: "invalid_request" }, 400);
  const raw = await parseJsonRequest(request);
  if (!raw.ok) return invalidJsonResponse(raw);
  const parsed = couponAttachSchema.safeParse(raw.value);
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);
  try {
    const existingKey = getCartCookie(request);
    const cartContext = existingKey
      ? await getOrCreateCart(existingKey)
      : await getOrCreateCart();
    const response = jsonResponse(
      await attachCoupon(cartContext.cartKey, parsed.data.code),
    );
    if (!existingKey)
      response.headers.set("Set-Cookie", cartCookieHeader(cartContext.cartKey));
    return response;
  } catch (error) {
    if (error instanceof CartError)
      return jsonResponse(
        { error: error.code },
        error.code === "coupon_limit" ? 409 : 400,
      );
    throw error;
  }
}

export async function DELETE(request: Request) {
  if (!isSafeMutation(request, getServerEnvironment().APP_ORIGIN))
    return jsonResponse({ error: "invalid_request" }, 400);
  const existingKey = getCartCookie(request);
  const cartContext = existingKey
    ? await getOrCreateCart(existingKey)
    : await getOrCreateCart();
  const response = jsonResponse(await detachCoupon(cartContext.cartKey));
  if (!existingKey)
    response.headers.set("Set-Cookie", cartCookieHeader(cartContext.cartKey));
  return response;
}

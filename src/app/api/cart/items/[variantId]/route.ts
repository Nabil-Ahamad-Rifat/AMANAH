import {
  parseJsonRequest,
  jsonResponse,
  invalidJsonResponse,
} from "@/lib/catalog/http";
import { objectIdSchema } from "@/lib/server/validation";
import { cartQuantitySchema } from "@/lib/cart/contracts";
import { CartError, getOrCreateCart, mutateCart } from "@/lib/cart/repository";
import {
  cartCookieHeader,
  getCartCookie,
  isSafeMutation,
} from "@/lib/cart/http";
import { getServerEnvironment } from "@/lib/server/environment";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ variantId: string }> },
) {
  const env = getServerEnvironment();
  if (!isSafeMutation(request, env.APP_ORIGIN))
    return jsonResponse({ error: "invalid_request" }, 400);
  const params = await context.params;
  const variantId = objectIdSchema.safeParse(params.variantId);
  if (!variantId.success)
    return jsonResponse({ error: "invalid_request" }, 400);
  const raw = await parseJsonRequest(request);
  if (!raw.ok) return invalidJsonResponse(raw);
  const parsed = cartQuantitySchema.safeParse(raw.value);
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);
  try {
    const existingKey = getCartCookie(request);
    const cartContext = existingKey
      ? await getOrCreateCart(existingKey)
      : await getOrCreateCart();
    const response = jsonResponse(
      await mutateCart(cartContext.cartKey, {
        type: "set",
        variantId: variantId.data,
        quantity: parsed.data.quantity,
      }),
    );
    if (!existingKey)
      response.headers.set("Set-Cookie", cartCookieHeader(cartContext.cartKey));
    return response;
  } catch (error) {
    if (error instanceof CartError)
      return jsonResponse({ error: error.code }, 409);
    throw error;
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ variantId: string }> },
) {
  const env = getServerEnvironment();
  if (!isSafeMutation(request, env.APP_ORIGIN))
    return jsonResponse({ error: "invalid_request" }, 400);
  const params = await context.params;
  const variantId = objectIdSchema.safeParse(params.variantId);
  if (!variantId.success)
    return jsonResponse({ error: "invalid_request" }, 400);
  try {
    return jsonResponse(
      await mutateCart(getCartCookie(request), {
        type: "remove",
        variantId: variantId.data,
      }),
    );
  } catch (error) {
    if (error instanceof CartError)
      return jsonResponse({ error: error.code }, 400);
    throw error;
  }
}

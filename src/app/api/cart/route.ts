import {
  parseJsonRequest,
  jsonResponse,
  invalidJsonResponse,
} from "@/lib/catalog/http";
import { getServerEnvironment } from "@/lib/server/environment";
import { cartLineMutationSchema } from "@/lib/cart/contracts";
import {
  CartError,
  getCartSnapshot,
  getOrCreateCart,
  mutateCart,
} from "@/lib/cart/repository";
import {
  cartCookieHeader,
  getCartCookie,
  isSafeMutation,
} from "@/lib/cart/http";

export async function GET(request: Request) {
  const key = getCartCookie(request);
  const result = key ? await getOrCreateCart(key) : await getOrCreateCart();
  const response = jsonResponse(await getCartSnapshot(result.cartKey));
  if (!key)
    response.headers.set("Set-Cookie", cartCookieHeader(result.cartKey));
  return response;
}

export async function POST(request: Request) {
  const env = getServerEnvironment();
  if (!isSafeMutation(request, env.APP_ORIGIN))
    return jsonResponse({ error: "invalid_request" }, 400);
  const raw = await parseJsonRequest(request);
  if (!raw.ok) return invalidJsonResponse(raw);
  const parsed = cartLineMutationSchema.safeParse(raw.value);
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);
  try {
    const existingKey = getCartCookie(request);
    const cartContext = existingKey
      ? await getOrCreateCart(existingKey)
      : await getOrCreateCart();
    const result = await mutateCart(cartContext.cartKey, {
      type: "add",
      variantId: parsed.data.variantId,
      quantity: parsed.data.quantity,
    });
    const response = jsonResponse(result);
    if (!existingKey) {
      response.headers.set("Set-Cookie", cartCookieHeader(cartContext.cartKey));
    }
    return response;
  } catch (error) {
    if (error instanceof CartError)
      return jsonResponse(
        { error: error.code },
        error.code === "line_limit" || error.code === "invalid_variant"
          ? 409
          : 400,
      );
    throw error;
  }
}

export async function DELETE(request: Request) {
  const env = getServerEnvironment();
  if (!isSafeMutation(request, env.APP_ORIGIN))
    return jsonResponse({ error: "invalid_request" }, 400);
  try {
    const result = await mutateCart(getCartCookie(request), { type: "clear" });
    return jsonResponse(result);
  } catch (error) {
    if (error instanceof CartError)
      return jsonResponse({ error: error.code }, 400);
    throw error;
  }
}

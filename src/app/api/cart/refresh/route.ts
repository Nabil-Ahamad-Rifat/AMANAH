import { jsonResponse } from "@/lib/catalog/http";
import { getOrCreateCart, getCartSnapshot } from "@/lib/cart/repository";
import { getCartCookie } from "@/lib/cart/http";

export async function POST(request: Request) {
  const key = getCartCookie(request);
  const result = key ? await getOrCreateCart(key) : await getOrCreateCart();
  return jsonResponse(await getCartSnapshot(result.cartKey));
}

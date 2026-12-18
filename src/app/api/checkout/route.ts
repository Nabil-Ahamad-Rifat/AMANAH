import {
  invalidJsonResponse,
  jsonResponse,
  parseJsonRequest,
} from "@/lib/catalog/http";
import { getCartCookie } from "@/lib/cart/http";
import { checkoutSchema, idempotencyKeySchema } from "@/lib/orders/contracts";
import { createCheckoutOrder, OrderError } from "@/lib/orders/repository";
import { fingerprintCheckout } from "@/lib/orders/policy";
import { getServerEnvironment } from "@/lib/server/environment";
import { logSecurityEvent } from "@/lib/server/security-audit";

async function verifyCaptcha(token: string): Promise<boolean> {
  const environment = getServerEnvironment();
  if (
    environment.APP_ENVIRONMENT !== "production" &&
    token === "development-pass"
  )
    return true;
  if (!environment.TURNSTILE_SECRET_KEY) return false;
  try {
    const response = await fetch(
      environment.TURNSTILE_VERIFY_URL ??
        "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          secret: environment.TURNSTILE_SECRET_KEY,
          response: token,
        }),
        signal: AbortSignal.timeout(5_000),
      },
    );
    if (!response.ok) return false;
    const result = (await response.json()) as { success?: boolean };
    return result.success === true;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  const raw = await parseJsonRequest(request);
  if (!raw.ok) return invalidJsonResponse(raw);
  const parsed = checkoutSchema.safeParse(raw.value);
  if (!parsed.success) return jsonResponse({ error: "invalid_request" }, 400);
  const key = getCartCookie(request);
  if (!key) return jsonResponse({ error: "cart_not_found" }, 400);
  const idempotencyKey = idempotencyKeySchema.safeParse(
    request.headers.get("Idempotency-Key"),
  );
  if (!idempotencyKey.success)
    return jsonResponse({ error: "idempotency_key_required" }, 400);
  if (!(await verifyCaptcha(parsed.data.captchaToken)))
    return jsonResponse({ error: "captcha_failed" }, 403);

  const environment = getServerEnvironment();
  if (!environment.ORDER_IDEMPOTENCY_SECRET)
    return jsonResponse({ error: "idempotency_secret_missing" }, 500);
  const fingerprintSource = {
    fullName: parsed.data.fullName,
    phone: parsed.data.phone,
    email: parsed.data.email,
    districtCode: parsed.data.districtCode,
    areaCode: parsed.data.areaCode,
    address: parsed.data.address,
    note: parsed.data.note ?? null,
    codConfirmed: parsed.data.codConfirmed,
  };
  const fingerprint = fingerprintCheckout(
    environment.ORDER_IDEMPOTENCY_SECRET,
    fingerprintSource,
  );
  try {
    const result = await createCheckoutOrder({
      cartKey: key,
      idempotencyKey: idempotencyKey.data,
      fingerprint,
      checkout: parsed.data,
      lookupSecret: environment.ORDER_IDEMPOTENCY_SECRET,
    });
    if (!result.repeated) {
      logSecurityEvent("order_created", {
        targetId: result.id,
      });
    }
    return jsonResponse(result, result.repeated ? 200 : 201);
  } catch (error) {
    if (error instanceof OrderError) {
      const status =
        error.code === "idempotency_conflict" ||
        error.code === "cart_conflict" ||
        error.code === "coupon_limit" ||
        error.code === "insufficient_stock"
          ? 409
          : error.code === "not_found" || error.code === "cart_empty"
            ? 404
            : 400;
      return jsonResponse({ error: error.code }, status);
    }
    throw error;
  }
}

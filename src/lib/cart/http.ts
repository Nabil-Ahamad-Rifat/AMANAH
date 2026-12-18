import { evaluateMutationRequestPolicy } from "@/lib/security/request-policy";

export function getCartCookie(request: Request): string | undefined {
  const cookie = request.headers.get("cookie");
  if (!cookie) return undefined;
  const pair = cookie
    .split(";")
    .map((value) => value.trim())
    .find((value) => value.startsWith("amanah_cart="));
  if (!pair) return undefined;
  const value = pair.slice("amanah_cart=".length);
  if (!/^[A-Za-z0-9_-]{43}$/u.test(value)) return undefined;
  return value;
}

export function cartCookieHeader(cartKey: string): string {
  return `amanah_cart=${cartKey}; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=${30 * 24 * 60 * 60}`;
}

export function isSafeMutation(
  request: Request,
  appOrigin: string | undefined,
): boolean {
  const result = evaluateMutationRequestPolicy({
    method: request.method,
    origin: request.headers.get("origin"),
    appOrigin,
    contentType: request.headers.get("content-type"),
    contentLength: request.headers.get("content-length")
      ? Number(request.headers.get("content-length"))
      : null,
  });
  return result.allowed;
}

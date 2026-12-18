import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createContentSecurityPolicy } from "@/lib/security/content-security-policy";
import { evaluateMutationRequestPolicy } from "@/lib/security/request-policy";

export function proxy(request: NextRequest) {
  if (
    !["GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"].includes(
      request.method,
    )
  ) {
    return NextResponse.json(
      { error: "Method not allowed" },
      { status: 405, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (process.env.NODE_ENV === "production") {
    const appOrigin = process.env.APP_ORIGIN;
    const validHttpsOrigin =
      appOrigin?.startsWith("https://") &&
      URL.canParse(appOrigin) &&
      new URL(appOrigin).origin === appOrigin;

    if (!validHttpsOrigin) {
      return NextResponse.json(
        { status: "misconfigured" },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }

    const forwardedProtocol = request.headers
      .get("x-forwarded-proto")
      ?.split(",")[0]
      .trim()
      .toLowerCase();
    const requestProtocol =
      forwardedProtocol || request.nextUrl.protocol.replace(":", "");

    if (requestProtocol !== "https") {
      const destination = new URL(
        `${request.nextUrl.pathname}${request.nextUrl.search}`,
        appOrigin,
      );

      return NextResponse.redirect(destination, 308);
    }
  }

  if (
    request.nextUrl.pathname.startsWith("/_next/static/") ||
    request.nextUrl.pathname.startsWith("/_next/image/") ||
    request.nextUrl.pathname === "/favicon.ico"
  ) {
    return NextResponse.next();
  }

  if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) {
    const contentLengthHeader = request.headers.get("content-length");
    const contentLength =
      contentLengthHeader !== null && /^\d+$/.test(contentLengthHeader)
        ? Number(contentLengthHeader)
        : null;
    const policy = evaluateMutationRequestPolicy({
      method: request.method,
      origin: request.headers.get("origin"),
      appOrigin: process.env.APP_ORIGIN,
      contentType: request.headers.get("content-type"),
      contentLength,
    });
    if (!policy.allowed) {
      const status =
        policy.reason === "content_type"
          ? 415
          : policy.reason === "body_size"
            ? 413
            : policy.reason === "origin"
              ? 403
              : 405;
      return NextResponse.json(
        { error: "Invalid mutation request" },
        { status, headers: { "Cache-Control": "no-store" } },
      );
    }
  }

  const nonce = Buffer.from(randomUUID()).toString("base64");
  const contentSecurityPolicy = createContentSecurityPolicy(
    nonce,
    process.env.NODE_ENV === "development",
  );
  const requestHeaders = new Headers(request.headers);

  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", contentSecurityPolicy);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  response.headers.set("Content-Security-Policy", contentSecurityPolicy);
  response.headers.set("Cache-Control", "private, no-store");
  if (
    request.nextUrl.pathname === "/checkout" ||
    request.nextUrl.pathname === "/tracking" ||
    request.nextUrl.pathname.startsWith("/api/tracking/")
  ) {
    response.headers.set("Referrer-Policy", "no-referrer");
  }

  return response;
}

export const config = {
  matcher: ["/:path*"],
};

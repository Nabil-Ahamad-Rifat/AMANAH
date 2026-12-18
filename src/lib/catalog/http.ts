import { z } from "zod";
import { CatalogCursorError } from "@/lib/catalog/cursor";
import { CatalogError } from "@/lib/catalog/repository";
import { InventoryError } from "@/lib/inventory/repository";
import { MAX_MUTATION_BODY_BYTES } from "@/lib/security/request-policy";

export function jsonResponse(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function parseJsonRequest(
  request: Request,
): Promise<
  | { ok: true; value: unknown }
  | { ok: false; reason: "invalid_json" | "body_too_large" }
> {
  let bytes: Uint8Array;
  try {
    bytes = await readBoundedRequestBody(request, MAX_MUTATION_BODY_BYTES);
  } catch (error) {
    return {
      ok: false,
      reason:
        error instanceof RequestBodyTooLargeError
          ? "body_too_large"
          : "invalid_json",
    };
  }
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, reason: "invalid_json" };
  }
}

export function invalidJsonResponse(result: {
  ok: false;
  reason: "invalid_json" | "body_too_large";
}): Response {
  return jsonResponse(
    { error: result.reason },
    result.reason === "body_too_large" ? 413 : 400,
  );
}

export class RequestBodyTooLargeError extends Error {
  constructor() {
    super("Request body exceeds the allowed size");
    this.name = "RequestBodyTooLargeError";
  }
}

export async function readBoundedRequestBody(
  request: Request,
  maximumBytes: number,
): Promise<Uint8Array> {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maximumBytes) {
      await reader.cancel();
      throw new RequestBodyTooLargeError();
    }
    chunks.push(value);
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

export function catalogErrorResponse(error: unknown): Response | null {
  if (error instanceof CatalogCursorError) {
    return jsonResponse({ error: "invalid_cursor" }, 400);
  }
  if (error instanceof CatalogError) {
    const status =
      error.code === "not_found"
        ? 404
        : error.code === "duplicate_slug" || error.code === "duplicate_sku"
          ? 409
          : error.code === "category_unavailable" ||
              error.code === "sale_price_invalid"
            ? 400
            : 409;
    return jsonResponse({ error: error.code }, status);
  }
  if (error instanceof z.ZodError) {
    return jsonResponse({ error: "invalid_request" }, 400);
  }
  return null;
}

export function inventoryErrorResponse(error: unknown): Response | null {
  if (!(error instanceof InventoryError)) return null;
  const status =
    error.code === "not_found"
      ? 404
      : error.code === "idempotency_conflict" ||
          error.code === "duplicate_location"
        ? 409
        : error.code === "location_unavailable" ||
            error.code === "insufficient_stock" ||
            error.code === "inventory_conflict" ||
            error.code === "reservation_conflict" ||
            error.code === "opening_balance_exists"
          ? 409
          : 400;
  return jsonResponse({ error: error.code }, status);
}

export function getQueryInput(request: Request): URLSearchParams {
  const url = new URL(request.url);
  if (url.href.length > 2_048) {
    throw new Error("Request URL is too long");
  }
  for (const key of url.searchParams.keys()) {
    if (url.searchParams.getAll(key).length !== 1) {
      throw new Error("Duplicate query parameter");
    }
  }
  return url.searchParams;
}

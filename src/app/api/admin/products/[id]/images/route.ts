import { revalidatePath } from "next/cache";
import { z } from "zod";
import { authorize } from "@/lib/auth/authorization";
import {
  deleteProductImageFromCloudinary,
  ImageUploadError,
  MAX_IMAGE_BYTES,
  processProductImage,
  storeProductImage,
} from "@/lib/catalog/images";
import {
  catalogErrorResponse,
  invalidJsonResponse,
  jsonResponse,
  parseJsonRequest,
  readBoundedRequestBody,
  RequestBodyTooLargeError,
} from "@/lib/catalog/http";
import { imageAltSchema } from "@/lib/catalog/schemas";
import {
  appendProductImage,
  getStaffProduct,
  removeProductImage,
} from "@/lib/catalog/repository";
import { objectIdSchema } from "@/lib/server/validation";
import { getServerEnvironment } from "@/lib/server/environment";
import { MAX_MUTATION_BODY_BYTES } from "@/lib/security/request-policy";
import { logSecurityEvent } from "@/lib/server/security-audit";

type RouteContext = { params: Promise<{ id: string }> };
const imageRemovalSchema = z
  .object({
    url: z.string().url().startsWith("https://res.cloudinary.com/"),
  })
  .strict();

function mapImageError(error: unknown): Response | null {
  if (!(error instanceof ImageUploadError)) return null;
  const status =
    error.code === "provider_not_configured"
      ? 503
      : error.code === "provider_failed" ||
          error.code === "provider_cleanup_pending"
        ? 502
        : error.code === "image_too_large"
          ? 413
          : 400;
  return jsonResponse({ error: error.code }, status);
}

export async function POST(request: Request, context: RouteContext) {
  const authorization = await authorize("product.update");
  if (!authorization.authorized) {
    return jsonResponse(
      { error: authorization.reason },
      authorization.reason === "unauthenticated" ? 401 : 403,
    );
  }
  const { id: rawId } = await context.params;
  const parsedId = objectIdSchema.safeParse(rawId);
  if (!parsedId.success) return jsonResponse({ error: "not_found" }, 404);
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  if (!contentType.startsWith("multipart/form-data;")) {
    return jsonResponse({ error: "invalid_request" }, 415);
  }
  let bytes: Uint8Array;
  try {
    bytes = await readBoundedRequestBody(request, MAX_MUTATION_BODY_BYTES);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return jsonResponse({ error: "body_too_large" }, 413);
    }
    throw error;
  }
  let form: FormData;
  try {
    const body = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(body).set(bytes);
    const headers = new Headers(request.headers);
    headers.delete("content-length");
    headers.delete("transfer-encoding");
    form = await new Request(request.url, {
      method: "POST",
      headers,
      body,
    }).formData();
  } catch {
    return jsonResponse({ error: "invalid_request" }, 400);
  }
  const files = form.getAll("file");
  const altValues = form.getAll("alt");
  const allowedFields = [...form.keys()].every(
    (key) => key === "file" || key === "alt",
  );
  if (
    files.length !== 1 ||
    altValues.length > 1 ||
    !allowedFields ||
    !(files[0] instanceof File) ||
    (altValues.length === 1 && typeof altValues[0] !== "string")
  ) {
    return jsonResponse({ error: "invalid_request" }, 400);
  }
  const file = files[0];
  if (file.size > MAX_IMAGE_BYTES) {
    return jsonResponse({ error: "image_too_large" }, 413);
  }
  const alt = imageAltSchema.safeParse(
    typeof altValues[0] === "string" ? altValues[0] : undefined,
  );
  if (!alt.success) return jsonResponse({ error: "invalid_request" }, 400);
  const product = await getStaffProduct(parsedId.data);
  if (!product) return jsonResponse({ error: "not_found" }, 404);

  const environment = getServerEnvironment();
  let stored: Awaited<ReturnType<typeof storeProductImage>>;
  try {
    const processed = await processProductImage({
      bytes: Buffer.from(await file.arrayBuffer()),
      declaredMimeType: file.type,
    });
    stored = await storeProductImage(processed, environment, alt.data);
  } catch (error) {
    if (
      error instanceof ImageUploadError &&
      error.code === "provider_cleanup_pending"
    ) {
      logSecurityEvent("product_image_orphaned", {
        actorId: authorization.userId,
        targetId: parsedId.data,
      });
    }
    return (
      mapImageError(error) ?? jsonResponse({ error: "invalid_image" }, 400)
    );
  }

  try {
    await appendProductImage(parsedId.data, stored);
  } catch (error) {
    try {
      await deleteProductImageFromCloudinary(stored.publicId, environment);
    } catch {
      logSecurityEvent("product_image_orphaned", {
        actorId: authorization.userId,
        targetId: parsedId.data,
      });
    }
    const mapped = catalogErrorResponse(error);
    if (mapped) return mapped;
    throw error;
  }
  logSecurityEvent("product_image_added", {
    actorId: authorization.userId,
    targetId: parsedId.data,
  });
  revalidatePath("/api/products");
  revalidatePath(`/api/products/${product.slug}`);
  const image = {
    url: stored.url,
    width: stored.width,
    height: stored.height,
    bytes: stored.bytes,
    alt: stored.alt,
  };
  return jsonResponse({ image }, 201);
}

export async function DELETE(request: Request, context: RouteContext) {
  const authorization = await authorize("product.update");
  if (!authorization.authorized) {
    return jsonResponse(
      { error: authorization.reason },
      authorization.reason === "unauthenticated" ? 401 : 403,
    );
  }
  const { id: rawId } = await context.params;
  const parsedId = objectIdSchema.safeParse(rawId);
  if (!parsedId.success) return jsonResponse({ error: "not_found" }, 404);
  const body = await parseJsonRequest(request);
  if (!body.ok) return invalidJsonResponse(body);
  const parsedBody = imageRemovalSchema.safeParse(body.value);
  if (!parsedBody.success) {
    return jsonResponse({ error: "invalid_request" }, 400);
  }
  let image;
  try {
    const product = await getStaffProduct(parsedId.data);
    if (!product) return jsonResponse({ error: "not_found" }, 404);
    image = await removeProductImage(parsedId.data, parsedBody.data.url);
  } catch (error) {
    const mapped = catalogErrorResponse(error);
    if (mapped) return mapped;
    throw error;
  }
  if (!image) return jsonResponse({ error: "not_found" }, 404);
  try {
    await deleteProductImageFromCloudinary(
      image.publicId,
      getServerEnvironment(),
    );
  } catch {
    logSecurityEvent("product_image_orphaned", {
      actorId: authorization.userId,
      targetId: parsedId.data,
    });
    return jsonResponse({ error: "image_cleanup_pending" }, 502);
  }
  logSecurityEvent("product_image_removed", {
    actorId: authorization.userId,
    targetId: parsedId.data,
  });
  revalidatePath("/api/products");
  const product = await getStaffProduct(parsedId.data);
  if (product) revalidatePath(`/api/products/${product.slug}`);
  return jsonResponse({ status: "removed" });
}

import "server-only";

import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { z } from "zod";
import type { ServerEnvironment } from "@/lib/config/environment";
import type { ProductImage } from "@/lib/catalog/repository";

export const MAX_IMAGE_BYTES = 900_000;
export const MAX_IMAGE_PIXELS = 20_000_000;
export const MAX_IMAGE_DIMENSION = 6_000;
export const MAX_IMAGE_OUTPUT_DIMENSION = 2_048;
export const MAX_IMAGE_OUTPUT_BYTES = 1_500_000;

const allowedMimeTypes = new Set(["image/jpeg", "image/png", "image/webp"]);

const cloudinaryUploadResponseSchema = z
  .object({
    public_id: z.string().min(1).max(256),
    secure_url: z.string().url(),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    bytes: z.number().int().positive(),
    format: z.literal("webp"),
  })
  .passthrough();

export class ImageUploadError extends Error {
  constructor(
    readonly code:
      | "provider_not_configured"
      | "invalid_image"
      | "image_too_large"
      | "image_dimensions"
      | "provider_failed"
      | "provider_cleanup_pending",
  ) {
    super(code);
    this.name = "ImageUploadError";
  }
}

export async function processProductImage(input: {
  bytes: Buffer;
  declaredMimeType: string;
}): Promise<{
  bytes: Buffer;
  width: number;
  height: number;
}> {
  if (
    input.bytes.byteLength === 0 ||
    input.bytes.byteLength > MAX_IMAGE_BYTES
  ) {
    throw new ImageUploadError("image_too_large");
  }
  if (!allowedMimeTypes.has(input.declaredMimeType.toLowerCase())) {
    throw new ImageUploadError("invalid_image");
  }

  try {
    const source = sharp(input.bytes, {
      failOn: "error",
      limitInputPixels: MAX_IMAGE_PIXELS,
      animated: false,
    });
    const metadata = await source.metadata();
    const expectedFormat = input.declaredMimeType.toLowerCase();
    const actualMimeType =
      metadata.format === "jpeg"
        ? "image/jpeg"
        : metadata.format === "png"
          ? "image/png"
          : metadata.format === "webp"
            ? "image/webp"
            : "";
    if (
      actualMimeType !== expectedFormat ||
      !metadata.width ||
      !metadata.height ||
      metadata.width > MAX_IMAGE_DIMENSION ||
      metadata.height > MAX_IMAGE_DIMENSION ||
      metadata.width * metadata.height > MAX_IMAGE_PIXELS ||
      (metadata.pages ?? 1) > 1
    ) {
      throw new ImageUploadError("image_dimensions");
    }

    const result = await sharp(input.bytes, {
      failOn: "error",
      limitInputPixels: MAX_IMAGE_PIXELS,
      animated: false,
    })
      .rotate()
      .resize({
        width: MAX_IMAGE_OUTPUT_DIMENSION,
        height: MAX_IMAGE_OUTPUT_DIMENSION,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 82, effort: 4 })
      .toBuffer({ resolveWithObject: true });

    if (result.info.width * result.info.height > MAX_IMAGE_PIXELS) {
      throw new ImageUploadError("image_dimensions");
    }
    if (result.data.byteLength > MAX_IMAGE_OUTPUT_BYTES) {
      throw new ImageUploadError("image_too_large");
    }
    return {
      bytes: result.data,
      width: result.info.width,
      height: result.info.height,
    };
  } catch (error) {
    if (error instanceof ImageUploadError) throw error;
    throw new ImageUploadError("invalid_image");
  }
}

function getCloudinaryCredentials(environment: ServerEnvironment) {
  const { CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } =
    environment;
  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) {
    throw new ImageUploadError("provider_not_configured");
  }
  return {
    cloudName: CLOUDINARY_CLOUD_NAME,
    apiKey: CLOUDINARY_API_KEY,
    apiSecret: CLOUDINARY_API_SECRET,
  };
}

export function createCloudinarySignature(
  parameters: Record<string, string | number>,
  apiSecret: string,
): string {
  const signatureBase = Object.entries(parameters)
    .filter(([, value]) => value !== "")
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
  return createHash("sha1")
    .update(`${signatureBase}${apiSecret}`)
    .digest("hex");
}

export async function storeProductImage(
  processed: { bytes: Buffer; width: number; height: number },
  environment: ServerEnvironment,
  alt: string,
): Promise<ProductImage> {
  const credentials = getCloudinaryCredentials(environment);
  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = `amanah/products/${randomUUID()}`;
  const parameters = {
    public_id: publicId,
    timestamp,
  };
  const form = new FormData();
  form.set(
    "file",
    new Blob([new Uint8Array(processed.bytes)], {
      type: "image/webp",
    }),
    `${publicId}.webp`,
  );
  form.set("api_key", credentials.apiKey);
  form.set("public_id", parameters.public_id);
  form.set("timestamp", String(timestamp));
  form.set(
    "signature",
    createCloudinarySignature(parameters, credentials.apiSecret),
  );

  let response: Response;
  try {
    response = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(credentials.cloudName)}/image/upload`,
      { method: "POST", body: form, signal: AbortSignal.timeout(15_000) },
    );
  } catch {
    try {
      await deleteProductImageFromCloudinary(publicId, environment);
    } catch {
      throw new ImageUploadError("provider_cleanup_pending");
    }
    throw new ImageUploadError("provider_failed");
  }
  if (!response.ok) {
    try {
      await deleteProductImageFromCloudinary(publicId, environment);
    } catch {
      throw new ImageUploadError("provider_cleanup_pending");
    }
    throw new ImageUploadError("provider_failed");
  }

  let raw: unknown;
  try {
    raw = await response.json();
  } catch {
    try {
      await deleteProductImageFromCloudinary(publicId, environment);
    } catch {
      throw new ImageUploadError("provider_cleanup_pending");
    }
    throw new ImageUploadError("provider_failed");
  }
  const parsed = cloudinaryUploadResponseSchema.safeParse(raw);
  if (
    !parsed.success ||
    !parsed.data.secure_url.startsWith("https://res.cloudinary.com/") ||
    parsed.data.public_id !== publicId ||
    parsed.data.width !== processed.width ||
    parsed.data.height !== processed.height ||
    parsed.data.bytes > MAX_IMAGE_OUTPUT_BYTES
  ) {
    try {
      await deleteProductImageFromCloudinary(publicId, environment);
    } catch {
      throw new ImageUploadError("provider_cleanup_pending");
    }
    throw new ImageUploadError("provider_failed");
  }
  return {
    publicId: parsed.data.public_id,
    url: parsed.data.secure_url,
    width: parsed.data.width,
    height: parsed.data.height,
    bytes: parsed.data.bytes,
    alt,
  };
}

export async function deleteProductImageFromCloudinary(
  publicId: string,
  environment: ServerEnvironment,
): Promise<void> {
  const credentials = getCloudinaryCredentials(environment);
  const timestamp = Math.floor(Date.now() / 1000);
  const parameters = {
    invalidate: "true",
    public_id: publicId,
    timestamp,
  };
  const form = new FormData();
  form.set("public_id", publicId);
  form.set("invalidate", "true");
  form.set("api_key", credentials.apiKey);
  form.set("timestamp", String(timestamp));
  form.set(
    "signature",
    createCloudinarySignature(parameters, credentials.apiSecret),
  );
  let response: Response;
  try {
    response = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(credentials.cloudName)}/image/destroy`,
      { method: "POST", body: form, signal: AbortSignal.timeout(10_000) },
    );
  } catch {
    throw new ImageUploadError("provider_failed");
  }
  if (!response.ok) throw new ImageUploadError("provider_failed");
  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new ImageUploadError("provider_failed");
  }
  const parsed = z
    .object({ result: z.enum(["ok", "not found"]) })
    .safeParse(result);
  if (!parsed.success) throw new ImageUploadError("provider_failed");
}

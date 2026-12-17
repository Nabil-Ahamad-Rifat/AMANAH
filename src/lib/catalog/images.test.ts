import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import sharp from "sharp";
import {
  createCloudinarySignature,
  MAX_IMAGE_BYTES,
  processProductImage,
  storeProductImage,
} from "./images";

describe("product image processing", () => {
  it("verifies and transforms supported raster data to bounded WebP", async () => {
    const png = await sharp({
      create: {
        width: 32,
        height: 24,
        channels: 3,
        background: "#123456",
      },
    })
      .png()
      .toBuffer();
    const processed = await processProductImage({
      bytes: png,
      declaredMimeType: "image/png",
    });
    const metadata = await sharp(processed.bytes).metadata();
    expect(metadata.format).toBe("webp");
    expect(processed.width).toBe(32);
    expect(processed.height).toBe(24);
  });

  it("rejects spoofed MIME types, SVG, and oversized input", async () => {
    await expect(
      processProductImage({
        bytes: Buffer.from("not an image"),
        declaredMimeType: "image/png",
      }),
    ).rejects.toMatchObject({ code: "invalid_image" });
    await expect(
      processProductImage({
        bytes: Buffer.from("<svg/>"),
        declaredMimeType: "image/svg+xml",
      }),
    ).rejects.toMatchObject({ code: "invalid_image" });
    await expect(
      processProductImage({
        bytes: Buffer.alloc(MAX_IMAGE_BYTES + 1),
        declaredMimeType: "image/jpeg",
      }),
    ).rejects.toMatchObject({ code: "image_too_large" });
  });

  it("rejects source images that exceed the dimension ceiling", async () => {
    const widePng = await sharp({
      create: {
        width: 6_001,
        height: 1,
        channels: 3,
        background: "#123456",
      },
    })
      .png()
      .toBuffer();
    await expect(
      processProductImage({
        bytes: widePng,
        declaredMimeType: "image/png",
      }),
    ).rejects.toMatchObject({ code: "image_dimensions" });
  });

  it("signs Cloudinary parameters independent of object insertion order", () => {
    expect(
      createCloudinarySignature(
        { timestamp: 123, public_id: "amanah/products/id" },
        "secret",
      ),
    ).toBe(
      createCloudinarySignature(
        { public_id: "amanah/products/id", timestamp: 123 },
        "secret",
      ),
    );
  });

  it("uses server-signed Cloudinary credentials and returns only verified metadata", async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        const form = init?.body as FormData;
        const publicId = String(form.get("public_id"));
        return Response.json({
          public_id: publicId,
          secure_url: `https://res.cloudinary.com/amanah/image/upload/${publicId}.webp`,
          width: 32,
          height: 24,
          bytes: 500,
          format: "webp",
        });
      },
    );
    vi.stubGlobal("fetch", fetchMock);
    try {
      const image = await storeProductImage(
        { bytes: Buffer.from("webp"), width: 32, height: 24 },
        {
          APP_ENVIRONMENT: "development",
          APP_ORIGIN: "http://localhost:3000",
          BETTER_AUTH_SECRET: "a-valid-test-secret-with-at-least-32-characters",
          MONGODB_DATABASE: "ecommerce_development",
          MONGODB_URI: "mongodb://127.0.0.1:27017/ecommerce_development",
          HSTS_ENABLED: "false",
          CLOUDINARY_CLOUD_NAME: "amanah",
          CLOUDINARY_API_KEY: "12345",
          CLOUDINARY_API_SECRET: "secret",
        },
        "Camera",
      );
      expect(image).toMatchObject({
        url: expect.stringMatching(/^https:\/\/res\.cloudinary\.com\//u),
        width: 32,
        height: 24,
        alt: "Camera",
      });
      expect(image.publicId).toMatch(/^amanah\/products\/[a-f0-9-]+$/u);
      const form = fetchMock.mock.calls[0][1]?.body as FormData;
      expect(form.get("api_key")).toBe("12345");
      expect(form.get("signature")).toMatch(/^[a-f0-9]{40}$/u);
      expect(JSON.stringify(image)).not.toContain("secret");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

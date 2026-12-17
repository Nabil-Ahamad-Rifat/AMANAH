import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

const cursorPayloadSchema = z
  .object({
    sort: z.enum(["newest", "price_asc", "price_desc"]),
    value: z.union([z.number().int().safe(), z.string().datetime()]),
    id: z.string().regex(/^[a-f0-9]{24}$/u),
    filter: z.string().regex(/^[a-f0-9]{64}$/u),
  })
  .strict();

export type CatalogSort = z.infer<typeof cursorPayloadSchema>["sort"];
export type CatalogCursor = z.infer<typeof cursorPayloadSchema>;

export class CatalogCursorError extends Error {
  constructor() {
    super("Invalid catalog cursor");
    this.name = "CatalogCursorError";
  }
}

export function createCatalogFilterFingerprint(input: {
  sort: CatalogSort;
  query?: string;
  categoryId?: string;
}): string {
  return createHash("sha256")
    .update(
      JSON.stringify({
        sort: input.sort,
        query: input.query?.trim().toLowerCase() ?? "",
        categoryId: input.categoryId ?? "",
      }),
    )
    .digest("hex");
}

export function encodeCatalogCursor(
  cursor: CatalogCursor,
  secret: string,
): string {
  const parsed = cursorPayloadSchema.parse(cursor);
  const payload = Buffer.from(JSON.stringify(parsed)).toString("base64url");
  const signature = createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");
  return `${payload}.${signature}`;
}

export function decodeCatalogCursor(
  token: string,
  secret: string,
  expectedFilter: string,
  expectedSort: CatalogSort,
): CatalogCursor {
  if (token.length > 512) {
    throw new CatalogCursorError();
  }
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) {
    throw new CatalogCursorError();
  }

  const expected = createHmac("sha256", secret).update(payload).digest();
  let actual: Buffer;
  try {
    actual = Buffer.from(signature, "base64url");
  } catch {
    throw new CatalogCursorError();
  }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    throw new CatalogCursorError();
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    throw new CatalogCursorError();
  }
  const parsedResult = cursorPayloadSchema.safeParse(decoded);
  if (!parsedResult.success) throw new CatalogCursorError();
  const parsed = parsedResult.data;
  if (parsed.filter !== expectedFilter || parsed.sort !== expectedSort) {
    throw new CatalogCursorError();
  }
  return parsed;
}

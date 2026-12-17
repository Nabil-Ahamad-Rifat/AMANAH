import { describe, expect, it } from "vitest";
import {
  createCatalogFilterFingerprint,
  decodeCatalogCursor,
  encodeCatalogCursor,
} from "./cursor";

describe("signed catalog cursors", () => {
  const secret = "test-secret-with-more-than-thirty-two-characters";
  const filter = createCatalogFilterFingerprint({
    sort: "newest",
    query: "camera",
  });
  const cursor = {
    sort: "newest" as const,
    value: "2026-01-01T00:00:00.000Z",
    id: "507f1f77bcf86cd799439011",
    filter,
  };

  it("round trips valid cursors", () => {
    const encoded = encodeCatalogCursor(cursor, secret);
    expect(decodeCatalogCursor(encoded, secret, filter, "newest")).toEqual(
      cursor,
    );
  });

  it("rejects tampering and cursor reuse with other filters", () => {
    const encoded = encodeCatalogCursor(cursor, secret);
    expect(() =>
      decodeCatalogCursor(`${encoded}x`, secret, filter, "newest"),
    ).toThrow();
    expect(() =>
      decodeCatalogCursor(
        encoded,
        secret,
        createCatalogFilterFingerprint({ sort: "newest", query: "laptop" }),
        "newest",
      ),
    ).toThrow();
  });
});

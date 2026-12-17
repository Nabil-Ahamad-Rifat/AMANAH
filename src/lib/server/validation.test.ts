import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import {
  bangladeshPhoneSchema,
  cursorPaginationSchema,
  hasUnsafeObjectKeys,
  moneyMinorUnitsSchema,
  normalizedTextSchema,
  objectIdSchema,
  paginationSchema,
  parseFiniteInteger,
  parseUrlSearchParams,
  utcDateSchema,
} from "./validation";

describe("server input validation", () => {
  it("rejects MongoDB operator and prototype-related object keys", () => {
    expect(hasUnsafeObjectKeys({ $where: "malicious" })).toBe(true);
    expect(hasUnsafeObjectKeys({ nested: { "role.name": "admin" } })).toBe(
      true,
    );
    expect(
      hasUnsafeObjectKeys(JSON.parse('{"__proto__":{"polluted":true}}')),
    ).toBe(true);
    expect(hasUnsafeObjectKeys({ name: "ordinary text" })).toBe(false);
  });

  it("bounds pagination and rejects unknown fields", () => {
    expect(paginationSchema.parse({ page: "2", limit: "20" })).toEqual({
      page: 2,
      limit: 20,
    });
    expect(() => paginationSchema.parse({ page: 1, limit: 101 })).toThrow();
    expect(() => paginationSchema.parse({ page: 1, unknown: true })).toThrow();
  });

  it("rejects duplicate URL keys and overlong URLs", () => {
    expect(parseUrlSearchParams(new URLSearchParams("page=2"), 20)).toEqual({
      page: "2",
    });
    expect(() =>
      parseUrlSearchParams(new URLSearchParams("page=1&page=2"), 20),
    ).toThrow();
    expect(() =>
      parseUrlSearchParams(new URLSearchParams("page=1"), 2_049),
    ).toThrow();
  });

  it("normalizes text and Bangladesh phone numbers", () => {
    expect(normalizedTextSchema(20).parse("  e\u0301clair  ")).toBe(
      "\u00e9clair",
    );
    expect(bangladeshPhoneSchema.parse("01712-345-678")).toBe("+8801712345678");
    expect(bangladeshPhoneSchema.parse("+8801812345678")).toBe(
      "+8801812345678",
    );
    expect(() => bangladeshPhoneSchema.parse("123")).toThrow();
  });

  it("validates ObjectIds and finite safe integers", () => {
    expect(objectIdSchema.parse("507f1f77bcf86cd799439011")).toBe(
      "507f1f77bcf86cd799439011",
    );
    expect(() => objectIdSchema.parse("not-an-object-id")).toThrow();
    expect(parseFiniteInteger("42")).toBe(42);
    expect(() => parseFiniteInteger(Number.MAX_SAFE_INTEGER + 1)).toThrow();
  });

  it("bounds cursor pagination, minor-unit money, and UTC timestamps", () => {
    expect(cursorPaginationSchema.parse({ limit: "20" })).toEqual({
      limit: 20,
    });
    expect(() => cursorPaginationSchema.parse({ limit: 101 })).toThrow();
    expect(moneyMinorUnitsSchema.parse(42)).toBe(42);
    expect(() => moneyMinorUnitsSchema.parse(-1)).toThrow();
    expect(() => moneyMinorUnitsSchema.parse(1.5)).toThrow();
    expect(utcDateSchema.parse("2026-01-01T00:00:00Z").toISOString()).toBe(
      "2026-01-01T00:00:00.000Z",
    );
    expect(() => utcDateSchema.parse("not-a-date")).toThrow();
  });
});

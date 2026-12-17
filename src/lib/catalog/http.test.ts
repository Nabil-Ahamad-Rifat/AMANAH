import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { parseJsonRequest } from "./http";

describe("bounded catalog request parsing", () => {
  it("parses JSON bodies without requiring content-length", async () => {
    const request = new Request("http://localhost/api/admin/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Camera" }),
    });
    await expect(parseJsonRequest(request)).resolves.toEqual({
      ok: true,
      value: { name: "Camera" },
    });
  });

  it("rejects malformed and oversized JSON bodies", async () => {
    const malformed = new Request("http://localhost/api/admin/products", {
      method: "POST",
      body: "{",
    });
    await expect(parseJsonRequest(malformed)).resolves.toEqual({
      ok: false,
      reason: "invalid_json",
    });

    const oversizedBody = new ArrayBuffer(1_048_577);
    const oversized = new Request("http://localhost/api/admin/products", {
      method: "POST",
      body: oversizedBody,
    });
    await expect(parseJsonRequest(oversized)).resolves.toEqual({
      ok: false,
      reason: "body_too_large",
    });
  });
});

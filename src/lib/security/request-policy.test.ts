import { describe, expect, it } from "vitest";
import { evaluateMutationRequestPolicy } from "./request-policy";

const base = {
  method: "POST",
  origin: "https://example.com",
  appOrigin: "https://example.com",
  contentType: "application/json",
  contentLength: 100,
};

describe("mutation request policy", () => {
  it("allows same-origin JSON mutations within the size limit", () => {
    expect(evaluateMutationRequestPolicy(base)).toEqual({ allowed: true });
  });

  it("rejects cross-origin requests", () => {
    expect(
      evaluateMutationRequestPolicy({ ...base, origin: "https://evil.test" }),
    ).toEqual({ allowed: false, reason: "origin" });
  });

  it("rejects unsupported content types and oversized bodies", () => {
    expect(
      evaluateMutationRequestPolicy({
        ...base,
        contentType: "text/html",
      }),
    ).toEqual({ allowed: false, reason: "content_type" });
    expect(
      evaluateMutationRequestPolicy({
        ...base,
        contentLength: 1_048_577,
      }),
    ).toEqual({ allowed: false, reason: "body_size" });
  });

  it("rejects mutation methods outside the allowlist", () => {
    expect(evaluateMutationRequestPolicy({ ...base, method: "TRACE" })).toEqual(
      { allowed: false, reason: "method" },
    );
  });
});

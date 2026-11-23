import { describe, expect, it } from "vitest";
import { createContentSecurityPolicy } from "./content-security-policy";

describe("createContentSecurityPolicy", () => {
  it("uses the request nonce and excludes unsafe inline scripts in production", () => {
    const policy = createContentSecurityPolicy("test-nonce", false);

    expect(policy).toContain("'nonce-test-nonce'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("upgrade-insecure-requests");
    expect(policy).not.toContain("'unsafe-inline'");
    expect(policy).not.toContain("'unsafe-eval'");
  });

  it("allows development runtime requirements without enabling unsafe inline scripts", () => {
    const policy = createContentSecurityPolicy("dev-nonce", true);

    expect(policy).toContain("'unsafe-eval'");
    expect(policy).toContain("ws://localhost:*");
    expect(policy).not.toContain("'unsafe-inline'");
    expect(policy).not.toContain("upgrade-insecure-requests");
  });
});

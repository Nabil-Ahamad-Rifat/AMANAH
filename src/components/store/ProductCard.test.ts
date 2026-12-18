import { describe, expect, it } from "vitest";
import { formatBdt } from "@/components/store/ProductCard";

describe("storefront money formatting", () => {
  it("formats integer poisha as BDT", () => {
    expect(formatBdt(4990)).toContain("49.90");
  });
});

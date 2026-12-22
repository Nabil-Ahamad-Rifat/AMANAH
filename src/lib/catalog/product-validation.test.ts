import { describe, expect, it } from "vitest";
import {
  productCreateSchema,
  productUpdateSchema,
} from "./product-validation";

const validProduct = {
  name: "Cotton shopper bag",
  sku: "bag-01",
  shortDescription: "A reusable cotton bag for everyday shopping.",
  details: {
    overview:
      "A reusable cotton bag for carrying daily purchases. Product details should describe only verified materials and dimensions.",
    features: ["Reusable design"],
    specifications: [{ name: "Material", value: "Cotton" }],
    packageContents: ["One bag"],
    careInstructions: "Wash according to the product label.",
  },
  priceMinor: 125000,
  status: "draft",
};

describe("product content validation", () => {
  it("normalizes product SKUs and accepts the structured description", () => {
    const parsed = productCreateSchema.safeParse(validProduct);

    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.sku).toBe("BAG-01");
  });

  it("rejects sale prices above the regular price", () => {
    const parsed = productCreateSchema.safeParse({
      ...validProduct,
      salePriceMinor: 125001,
    });

    expect(parsed.success).toBe(false);
  });

  it("rejects unknown fields and empty updates", () => {
    expect(
      productCreateSchema.safeParse({ ...validProduct, isAdmin: true }).success,
    ).toBe(false);
    expect(productUpdateSchema.safeParse({}).success).toBe(false);
  });
});

"use client";

import { useState } from "react";
import { formatBdt } from "@/components/store/ProductCard";

type Variant = {
  id: string;
  sku: string;
  attributes: {
    size?: string;
    color?: string;
    storage?: string;
    weight?: string;
  };
  price?: number;
};

export function VariantPurchase({
  variants,
  basePrice,
}: {
  variants: Variant[];
  basePrice: number;
}) {
  const [variantId, setVariantId] = useState(variants[0]?.id ?? "");
  const [quantity, setQuantity] = useState(1);
  const [message, setMessage] = useState("");
  const variant = variants.find((item) => item.id === variantId);
  async function addToCart() {
    setMessage("");
    if (!variantId) {
      setMessage("A variant is not available.");
      return;
    }
    const response = await fetch("/api/cart", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ variantId, quantity }),
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) {
      setMessage(
        result.error === "invalid_variant"
          ? "This variant is unavailable."
          : "Could not add to cart.",
      );
      return;
    }
    setMessage("Added to cart.");
  }
  if (!variants.length) return null;
  return (
    <div className="mt-8 space-y-4">
      <label className="block">
        <span className="mb-2 block text-sm font-medium">Variant</span>
        <select
          className="w-full border p-3"
          value={variantId}
          onChange={(event) => setVariantId(event.target.value)}
        >
          {variants.map((item) => (
            <option key={item.id} value={item.id}>
              {[
                item.attributes.color,
                item.attributes.size,
                item.attributes.storage,
                item.attributes.weight,
              ]
                .filter(Boolean)
                .join(" / ") || item.sku}
            </option>
          ))}
        </select>
      </label>
      <div className="flex items-center gap-3">
        <label>
          <span className="sr-only">Quantity</span>
          <input
            className="w-24 border p-3"
            type="number"
            min={1}
            max={1000}
            value={quantity}
            onChange={(event) => setQuantity(Number(event.target.value))}
          />
        </label>
        <button
          className="rounded bg-zinc-950 px-5 py-3 font-medium text-white"
          type="button"
          onClick={addToCart}
        >
          Add to cart
        </button>
      </div>
      {variant ? (
        <p className="text-sm text-zinc-600">
          {formatBdt(variant.price ?? basePrice)}
        </p>
      ) : null}
      {message ? (
        <p aria-live="polite" className="text-sm">
          {message}
        </p>
      ) : null}
    </div>
  );
}

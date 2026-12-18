"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

type CartItem = {
  variantId: string;
  name: string;
  sku: string;
  quantity: number;
  unitPrice: number;
  lineSubtotal: number;
};

type CartSnapshot = {
  revision: number;
  couponCode: string | null;
  items: CartItem[];
  removedVariantIds: string[];
  totals: {
    subtotal: number;
    discount: number;
    deliveryFee: number;
    grandTotal: number;
  };
};

function formatBdt(amount: number): string {
  return new Intl.NumberFormat("en-BD", {
    style: "currency",
    currency: "BDT",
  }).format(amount / 100);
}

export default function CartPage() {
  const [cart, setCart] = useState<CartSnapshot | null>(null);
  const [coupon, setCoupon] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    void fetch("/api/cart", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json();
        if (!response.ok) {
          setError("Could not load cart.");
          return;
        }
        setCart(result);
      })
      .catch(() => setError("Could not load cart."));
  }, []);

  async function updateQuantity(variantId: string, quantity: number) {
    const response = await fetch(`/api/cart/items/${variantId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ quantity }),
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) setError(result.error ?? "Could not update quantity.");
    else setCart(result);
  }

  async function removeItem(variantId: string) {
    const response = await fetch(`/api/cart/items/${variantId}`, {
      method: "DELETE",
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) setError(result.error ?? "Could not remove item.");
    else setCart(result);
  }

  async function attachCoupon() {
    const response = await fetch("/api/cart/coupon", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: coupon }),
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) setError(result.error ?? "Coupon could not be applied.");
    else setCart(result);
  }

  async function detachCoupon() {
    const response = await fetch("/api/cart/coupon", {
      method: "DELETE",
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) setError(result.error ?? "Coupon could not be removed.");
    else setCart(result);
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <h1 className="text-3xl font-semibold">Cart</h1>
      {!cart ? (
        <p className="mt-6" role="status">
          Loading cart...
        </p>
      ) : cart.items.length === 0 ? (
        <div className="mt-8 rounded border p-8 text-center">
          <p className="text-zinc-600">Your cart is empty.</p>
          <Link
            className="mt-4 inline-block rounded bg-zinc-950 px-5 py-3 text-white"
            href="/products"
          >
            Continue shopping
          </Link>
        </div>
      ) : (
        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_320px]">
          <div className="space-y-4">
            {cart.removedVariantIds.length > 0 ? (
              <p
                className="rounded border border-amber-300 bg-amber-50 p-3 text-sm"
                role="status"
              >
                Some unavailable variants were removed during refresh.
              </p>
            ) : null}
            {cart.items.map((item) => (
              <article
                className="grid gap-4 rounded border p-4 sm:grid-cols-[1fr_auto]"
                key={item.variantId}
              >
                <div>
                  <h2 className="font-semibold">{item.name}</h2>
                  <p className="text-sm text-zinc-600">{item.sku}</p>
                  <p className="mt-2">{formatBdt(item.lineSubtotal)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    className="w-20 border p-2"
                    aria-label={`Quantity for ${item.name}`}
                    type="number"
                    min={1}
                    max={1000}
                    value={item.quantity}
                    onChange={(event) =>
                      void updateQuantity(
                        item.variantId,
                        Number(event.target.value),
                      )
                    }
                  />
                  <button
                    className="text-sm underline"
                    type="button"
                    onClick={() => void removeItem(item.variantId)}
                  >
                    Remove
                  </button>
                </div>
              </article>
            ))}
          </div>
          <aside className="h-fit rounded border p-5">
            <h2 className="text-xl font-semibold">Summary</h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <dt>Subtotal</dt>
                <dd>{formatBdt(cart.totals.subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt>Discount</dt>
                <dd>-{formatBdt(cart.totals.discount)}</dd>
              </div>
              <div className="flex justify-between font-semibold">
                <dt>Total</dt>
                <dd>{formatBdt(cart.totals.grandTotal)}</dd>
              </div>
            </dl>
            <div className="mt-5 flex gap-2">
              <input
                className="min-w-0 flex-1 border p-2"
                value={coupon}
                onChange={(event) => setCoupon(event.target.value)}
                placeholder="Coupon code"
              />
              <button
                className="border px-3"
                type="button"
                onClick={() => void attachCoupon()}
              >
                Apply
              </button>
            </div>
            {cart.couponCode ? (
              <button
                className="mt-3 text-sm underline"
                type="button"
                onClick={() => void detachCoupon()}
              >
                Remove {cart.couponCode}
              </button>
            ) : null}
            {error ? (
              <p className="mt-3 text-sm text-red-700" role="alert">
                {error}
              </p>
            ) : null}
            <Link
              className="mt-6 block rounded bg-zinc-950 px-4 py-3 text-center text-white"
              href="/checkout"
            >
              Proceed to checkout
            </Link>
          </aside>
        </div>
      )}
    </main>
  );
}

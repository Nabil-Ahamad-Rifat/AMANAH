"use client";

import { useEffect, useState, type FormEvent } from "react";

type CartSnapshot = {
  items: unknown[];
  totals: { subtotal: number; discount: number; grandTotal: number };
};

type Zone = {
  districtCode: string;
  areaCode: string;
  codEnabled: boolean;
};

declare global {
  interface Window {
    turnstile?: {
      render: (
        element: HTMLElement,
        options: { sitekey: string; callback: (token: string) => void },
      ) => void;
    };
  }
}

export default function CheckoutPage() {
  const [cart, setCart] = useState<CartSnapshot | null>(null);
  const [zones, setZones] = useState<Zone[]>([]);
  const [captchaToken, setCaptchaToken] = useState("");
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<{
    publicReference: string;
    trackingToken: string | null;
  } | null>(null);

  useEffect(() => {
    void Promise.all([
      fetch("/api/cart", { cache: "no-store" }).then((response) =>
        response.json(),
      ),
      fetch("/api/delivery-zones", { cache: "no-store" }).then((response) =>
        response.json(),
      ),
    ]).then(([cartResult, zonesResult]) => {
      setCart(cartResult as CartSnapshot);
      setZones(zonesResult.items ?? []);
    });

    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js";
    script.async = true;
    script.onload = () => {
      const element = document.getElementById("turnstile");
      if (element && window.turnstile) {
        window.turnstile.render(element, {
          sitekey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "",
          callback: setCaptchaToken,
        });
      }
    };
    document.head.appendChild(script);
    return () => script.remove();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    if (!captchaToken) {
      setError("Complete the CAPTCHA challenge.");
      return;
    }
    const body = {
      fullName: form.get("fullName"),
      phone: form.get("phone"),
      email: form.get("email"),
      districtCode: form.get("districtCode"),
      areaCode: form.get("areaCode"),
      address: form.get("address"),
      note: form.get("note") || undefined,
      codConfirmed: form.get("codConfirmed") === "on",
      captchaToken,
    };
    const idempotencyKey =
      globalThis.crypto?.randomUUID?.() ??
      `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const response = await fetch("/api/checkout", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) {
      setError(result.error ?? "Checkout failed.");
      return;
    }
    setConfirmation({
      publicReference: result.publicReference,
      trackingToken: result.trackingToken,
    });
  }

  if (confirmation) {
    return (
      <main className="mx-auto max-w-xl p-6">
        <h1 className="text-2xl font-semibold">Order received</h1>
        <p className="mt-3">Public reference: {confirmation.publicReference}</p>
        {confirmation.trackingToken ? (
          <p className="mt-3 break-all rounded border p-3">
            Tracking token: {confirmation.trackingToken}
          </p>
        ) : (
          <p className="mt-3">
            This retry returned the existing order. Save the original tracking
            token.
          </p>
        )}
        <p className="mt-3 text-sm text-zinc-600">
          This token is shown once. It does not prove phone or email ownership.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-xl space-y-6 p-6">
      <h1 className="text-3xl font-semibold">Guest checkout</h1>
      {cart ? (
        <p>Total: {(cart.totals.grandTotal / 100).toFixed(2)} BDT</p>
      ) : (
        <p>Loading cart...</p>
      )}
      <form className="space-y-3" onSubmit={submit}>
        <input
          className="w-full border p-2"
          name="fullName"
          required
          minLength={1}
          maxLength={100}
          placeholder="Full name"
        />
        <input
          className="w-full border p-2"
          name="phone"
          required
          pattern="01[3-9][0-9]{8}"
          placeholder="01XXXXXXXXX"
        />
        <input
          className="w-full border p-2"
          name="email"
          required
          type="email"
          placeholder="name@gmail.com"
        />
        <select
          className="w-full border p-2"
          name="districtCode"
          required
          defaultValue=""
        >
          <option value="" disabled>
            District
          </option>
          {[...new Set(zones.map((zone) => zone.districtCode))].map(
            (district) => (
              <option key={district} value={district}>
                {district}
              </option>
            ),
          )}
        </select>
        <select
          className="w-full border p-2"
          name="areaCode"
          required
          defaultValue=""
        >
          <option value="" disabled>
            Area
          </option>
          {zones.map((zone) => (
            <option
              key={`${zone.districtCode}-${zone.areaCode}`}
              value={zone.areaCode}
            >
              {zone.districtCode} - {zone.areaCode}
            </option>
          ))}
        </select>
        <textarea
          className="w-full border p-2"
          name="address"
          required
          minLength={1}
          maxLength={500}
          placeholder="Delivery address"
        />
        <textarea
          className="w-full border p-2"
          name="note"
          maxLength={500}
          placeholder="Optional note"
        />
        <label className="flex gap-2">
          <input name="codConfirmed" type="checkbox" required />
          Confirm Cash on Delivery
        </label>
        <div id="turnstile" />
        {error ? <p className="text-red-700">{error}</p> : null}
        <button className="rounded bg-black px-4 py-2 text-white" type="submit">
          Place COD order
        </button>
      </form>
    </main>
  );
}

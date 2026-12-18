"use client";

import { useState, type FormEvent } from "react";

export default function TrackingPage() {
  const [tracking, setTracking] = useState<Record<string, unknown> | null>(
    null,
  );
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = new FormData(event.currentTarget);
    const publicReference = String(form.get("publicReference") ?? "");
    const trackingToken = String(form.get("trackingToken") ?? "");
    const sessionResponse = await fetch("/api/tracking/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ publicReference, trackingToken }),
      cache: "no-store",
    });
    if (!sessionResponse.ok) {
      setError("Tracking details were not accepted.");
      return;
    }
    const response = await fetch("/api/tracking/order", {
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) {
      setError("Tracking details were not accepted.");
      return;
    }
    setTracking(result);
  }

  return (
    <main className="mx-auto max-w-xl space-y-6 p-6">
      <h1 className="text-3xl font-semibold">Track order</h1>
      {tracking ? (
        <dl className="space-y-2 rounded border p-4">
          <div>
            <dt className="font-medium">Status</dt>
            <dd>{String(tracking.fulfillmentState)}</dd>
          </div>
          <div>
            <dt className="font-medium">Payment</dt>
            <dd>{String(tracking.paymentState)}</dd>
          </div>
          {typeof tracking.maskedName === "string" ? (
            <div>
              <dt className="font-medium">Name</dt>
              <dd>{tracking.maskedName}</dd>
            </div>
          ) : null}
        </dl>
      ) : (
        <form className="space-y-3" onSubmit={submit}>
          <input
            className="w-full border p-2"
            name="publicReference"
            required
            minLength={16}
            maxLength={64}
            placeholder="Public order reference"
          />
          <input
            className="w-full border p-2"
            name="trackingToken"
            required
            minLength={32}
            maxLength={128}
            placeholder="Tracking token"
          />
          {error ? <p className="text-red-700">{error}</p> : null}
          <button
            className="rounded bg-black px-4 py-2 text-white"
            type="submit"
          >
            Track
          </button>
        </form>
      )}
    </main>
  );
}

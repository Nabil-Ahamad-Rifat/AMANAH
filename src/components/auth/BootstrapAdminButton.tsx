"use client";

import { useState } from "react";

export function BootstrapAdminButton() {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function bootstrap() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/bootstrap", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Setup failed.");
      window.location.assign("/dashboard");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Setup failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button
        className="rounded bg-zinc-950 px-4 py-2 font-medium text-white disabled:opacity-60"
        type="button"
        disabled={busy}
        onClick={() => void bootstrap()}
      >
        {busy ? "Setting up..." : "Set up initial administrator"}
      </button>
      {message ? (
        <p className="mt-3 text-sm text-red-700" role="status">
          {message}
        </p>
      ) : null}
    </div>
  );
}

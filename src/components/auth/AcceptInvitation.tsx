"use client";

import { useState } from "react";

export function AcceptInvitation({ token }: { token: string }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function accept() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/staff/invitations/accept", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not accept invitation.");
      window.location.assign("/dashboard");
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not accept invitation.",
      );
    } finally {
      setBusy(false);
    }
  }

  const signInHref = `/auth/sign-in?audience=staff&next=${encodeURIComponent(`/invite?token=${token}`)}`;

  return (
    <main className="mx-auto flex min-h-screen max-w-lg items-center px-4 py-12">
      <section className="w-full rounded-xl border p-6">
        <h1 className="text-2xl font-semibold">Staff invitation</h1>
        <p className="mt-2 text-sm text-zinc-600">
          Sign in with the invited email address, then accept this invitation.
          Invitations expire after 24 hours.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <a
            className="rounded border px-4 py-2 font-medium"
            href={signInHref}
          >
            Sign in with invited email
          </a>
          <button
            className="rounded bg-zinc-950 px-4 py-2 font-medium text-white disabled:opacity-60"
            type="button"
            disabled={busy}
            onClick={() => void accept()}
          >
            {busy ? "Accepting..." : "Accept invitation"}
          </button>
        </div>
        {message ? (
          <p className="mt-4 text-sm" role="status">
            {message}
          </p>
        ) : null}
      </section>
    </main>
  );
}

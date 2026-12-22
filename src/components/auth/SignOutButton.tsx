"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth/client";

export function SignOutButton() {
  const [busy, setBusy] = useState(false);

  async function signOut() {
    setBusy(true);
    await authClient.signOut();
    window.location.assign("/");
  }

  return (
    <button
      className="rounded border px-3 py-2 text-sm font-medium disabled:opacity-60"
      type="button"
      disabled={busy}
      onClick={() => void signOut()}
    >
      {busy ? "Signing out..." : "Sign out"}
    </button>
  );
}

"use client";

import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth/client";

export function SignInForm({
  audience,
  redirectTo,
}: {
  audience: "customer" | "staff";
  redirectTo?: string;
}) {
  const [email, setEmail] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function sendCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const result = await authClient.emailOtp.sendVerificationOtp({
      email,
      type: "sign-in",
    });
    setBusy(false);
    if (result.error) {
      setMessage("Could not send the sign-in code. Check email settings and try again.");
      return;
    }
    setCodeSent(true);
    setMessage("If this address can sign in, a verification code has been sent.");
  }

  async function verifyCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const formData = new FormData(event.currentTarget);
    const code = String(formData.get("code") ?? "").trim();
    const result = await authClient.signIn.emailOtp({ email, otp: code });
    setBusy(false);
    if (result.error) {
      setMessage("The code is invalid or expired. Request a new code and try again.");
      return;
    }
    window.location.assign(
      redirectTo ??
        (audience === "staff" ? "/dashboard" : "/customer/dashboard"),
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-lg items-center px-4 py-12">
      <section className="w-full rounded-xl border p-6 shadow-sm">
        <p className="text-sm font-medium uppercase tracking-widest text-zinc-500">
          {audience === "staff" ? "Protected staff access" : "Customer account"}
        </p>
        <h1 className="mt-2 text-3xl font-semibold">Sign in</h1>
        <p className="mt-2 text-sm text-zinc-600">
          A one-time email code verifies every new sign-in. Codes expire after
          five minutes.
        </p>
        <form
          className="mt-6 grid gap-4"
          onSubmit={codeSent ? verifyCode : sendCode}
        >
          <label className="grid gap-1 text-sm font-medium">
            Email address
            <input
              className="rounded border p-3 font-normal"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.currentTarget.value)}
              disabled={codeSent || busy}
            />
          </label>
          {codeSent ? (
            <label className="grid gap-1 text-sm font-medium">
              Email code
              <input
                className="rounded border p-3 font-mono font-normal"
                name="code"
                type="text"
                autoComplete="one-time-code"
                inputMode="numeric"
                minLength={6}
                maxLength={6}
                pattern="[0-9]{6}"
                required
              />
            </label>
          ) : null}
          <button
            className="rounded bg-zinc-950 px-4 py-3 font-medium text-white disabled:opacity-60"
            type="submit"
            disabled={busy}
          >
            {busy
              ? "Please wait..."
              : codeSent
                ? "Verify and sign in"
                : "Send sign-in code"}
          </button>
        </form>
        {message ? (
          <p className="mt-4 text-sm text-zinc-700" role="status">
            {message}
          </p>
        ) : null}
      </section>
    </main>
  );
}

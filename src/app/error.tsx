"use client";

export default function StorefrontError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto max-w-xl px-4 py-16 text-center">
      <h1 className="text-3xl font-semibold">Something went wrong</h1>
      <p className="mt-3 text-zinc-600">
        We could not load this part of the storefront.
      </p>
      <button
        className="mt-6 rounded bg-zinc-950 px-5 py-3 text-white"
        type="button"
        onClick={reset}
      >
        Try again
      </button>
    </main>
  );
}

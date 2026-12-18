import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-xl px-4 py-16 text-center">
      <h1 className="text-3xl font-semibold">Not available</h1>
      <p className="mt-3 text-zinc-600">
        The page or product you requested could not be found.
      </p>
      <Link
        className="mt-6 inline-block rounded bg-zinc-950 px-5 py-3 text-white"
        href="/products"
      >
        Browse products
      </Link>
    </main>
  );
}

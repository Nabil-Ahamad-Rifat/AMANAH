import Link from "next/link";

export function StoreHeader() {
  return (
    <header className="border-b border-zinc-200 bg-white">
      <nav
        className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4"
        aria-label="Main navigation"
      >
        <Link className="text-xl font-semibold" href="/">
          AMANAH
        </Link>
        <div className="flex items-center gap-5 text-sm">
          <Link href="/products">Shop</Link>
          <Link href="/categories">Categories</Link>
          <Link href="/cart">Cart</Link>
        </div>
      </nav>
    </header>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { getCurrentUser } from "@/lib/auth/authorization";

export const metadata = {
  title: "Customer dashboard | AMANAH",
  robots: { index: false, follow: false },
};

export default async function CustomerDashboardPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/auth/sign-in?audience=customer&next=/customer/dashboard");
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-10">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium uppercase tracking-widest text-zinc-500">
            Customer account
          </p>
          <h1 className="mt-2 text-3xl font-semibold">Your dashboard</h1>
          <p className="mt-2 text-sm text-zinc-600">
            Signed in as {user.email}
          </p>
        </div>
        <SignOutButton />
      </header>
      <section className="mt-8 rounded-xl border border-dashed p-8">
        <h2 className="text-xl font-semibold">Your orders</h2>
        <p className="mt-2 text-sm text-zinc-600">
          Orders placed by this verified account will appear here. Guest orders
          remain accessible only with their individual tracking link.
        </p>
        <Link className="mt-5 inline-flex rounded bg-zinc-950 px-4 py-2 text-white" href="/">
          Continue shopping
        </Link>
      </section>
    </main>
  );
}

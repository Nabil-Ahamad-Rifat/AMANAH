import Link from "next/link";
import { redirect } from "next/navigation";
import { BootstrapAdminButton } from "@/components/auth/BootstrapAdminButton";
import { SignOutButton } from "@/components/auth/SignOutButton";
import {
  getCurrentStaff,
  getCurrentUser,
} from "@/lib/auth/authorization";
import { StaffAccount } from "@/lib/auth/staff";
import { connectToMongo } from "@/lib/server/db/mongoose";

export const metadata = {
  title: "Staff dashboard | AMANAH",
  robots: { index: false, follow: false },
};

const modules = [
  {
    href: "/dashboard/products",
    title: "Products",
    detail: "Catalog and product descriptions",
  },
  {
    href: "/dashboard/orders",
    title: "Orders",
    detail: "Review and update order states",
  },
  {
    href: "/dashboard/team",
    title: "Staff access",
    detail: "Invite staff and manage access",
  },
  {
    href: "/dashboard/courier",
    title: "Courier settings",
    detail: "Provider connection and delivery settings",
  },
];

export default async function StaffDashboardPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/auth/sign-in?audience=staff&next=/dashboard");
  }

  const staff = await getCurrentStaff();
  if (!staff) {
    const initialAdminEmail = process.env.INITIAL_ADMIN_EMAIL
      ?.trim()
      .toLowerCase();
    await connectToMongo();
    const staffExists = await StaffAccount.exists({});
    const canBootstrap =
      !staffExists && initialAdminEmail === user.email.toLowerCase();

    return (
      <main className="mx-auto max-w-3xl px-4 py-12">
        <section className="rounded-xl border p-6">
          <p className="text-sm font-medium uppercase tracking-widest text-zinc-500">
            Verified account
          </p>
          <h1 className="mt-2 text-2xl font-semibold">Staff access required</h1>
          <p className="mt-3 text-zinc-600">
            This verified account does not currently have an active staff role.
            Staff access is granted by invitation and is checked on every
            protected request.
          </p>
          {canBootstrap ? (
            <div className="mt-6">
              <p className="mb-3 text-sm text-zinc-600">
                This address is configured as the initial administrator.
              </p>
              <BootstrapAdminButton />
            </div>
          ) : null}
          <div className="mt-6">
            <SignOutButton />
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium uppercase tracking-widest text-zinc-500">
            Staff workspace
          </p>
          <h1 className="mt-2 text-3xl font-semibold">AMANAH dashboard</h1>
          <p className="mt-2 text-sm text-zinc-600">
            Signed in as {staff.user.email} · {staff.role.replaceAll("_", " ")}
          </p>
        </div>
        <SignOutButton />
      </header>
      <section className="mt-8 grid gap-4 sm:grid-cols-2">
        {modules.map((module) => (
          <Link
            className="rounded-xl border p-5 transition hover:bg-zinc-50"
            href={module.href}
            key={module.href}
          >
            <h2 className="font-semibold">{module.title}</h2>
            <p className="mt-2 text-sm text-zinc-600">{module.detail}</p>
          </Link>
        ))}
      </section>
    </main>
  );
}

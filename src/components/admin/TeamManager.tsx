"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { SignOutButton } from "@/components/auth/SignOutButton";
import type { StaffRole } from "@/lib/auth/staff";

type StaffMember = {
  userId: string;
  email: string;
  role: StaffRole;
  status: "active" | "suspended";
  createdAt: string;
};

export function TeamManager({
  initialMembers,
  role,
  invitationRoles,
}: {
  initialMembers: StaffMember[];
  role: StaffRole;
  invitationRoles: StaffRole[];
}) {
  const [members, setMembers] = useState(initialMembers);
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<StaffRole | "">(
    invitationRoles[0] ?? "",
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!inviteRole) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/staff/invitations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, role: inviteRole }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not send invitation.");
      setEmail("");
      setMessage(`Invitation sent for the ${inviteRole.replaceAll("_", " ")} role.`);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not send invitation.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function updateMember(
    member: StaffMember,
    status: StaffMember["status"],
  ) {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(
        `/api/admin/staff/${encodeURIComponent(member.userId)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ status }),
        },
      );
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Could not update access.");
      setMembers((current) =>
        current.map((item) =>
          item.userId === member.userId ? result.member : item,
        ),
      );
      setMessage("Staff access updated and existing sessions revoked.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update access.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link className="text-sm text-zinc-600 hover:underline" href="/dashboard">
            ← Dashboard
          </Link>
          <h1 className="mt-2 text-3xl font-semibold">Staff access</h1>
          <p className="mt-1 text-sm text-zinc-600">
            Invites expire after 24 hours and grant only the selected role.
          </p>
        </div>
        <SignOutButton />
      </header>

      {invitationRoles.length ? (
        <form
          className="mt-8 grid gap-3 rounded-xl border p-5 sm:grid-cols-[1fr_220px_auto]"
          onSubmit={invite}
        >
          <label className="grid gap-1 text-sm font-medium">
            Invite by email
            <input
              className="rounded border p-2 font-normal"
              type="email"
              required
              maxLength={254}
              value={email}
              onChange={(event) => setEmail(event.currentTarget.value)}
            />
          </label>
          <label className="grid gap-1 text-sm font-medium">
            Access role
            <select
              className="rounded border p-2 font-normal"
              required
              value={inviteRole}
              onChange={(event) =>
                setInviteRole(event.currentTarget.value as StaffRole)
              }
            >
              {invitationRoles.map((option) => (
                <option key={option} value={option}>
                  {option.replaceAll("_", " ")}
                </option>
              ))}
            </select>
          </label>
          <button
            className="self-end rounded bg-zinc-950 px-4 py-2 font-medium text-white disabled:opacity-60"
            type="submit"
            disabled={busy}
          >
            Send invitation
          </button>
        </form>
      ) : null}

      <section className="mt-8" aria-labelledby="team-heading">
        <h2 id="team-heading" className="text-xl font-semibold">
          Active and suspended staff ({members.length})
        </h2>
        <div className="mt-4 grid gap-3">
          {members.map((member) => (
            <article
              className="flex flex-wrap items-center justify-between gap-4 rounded-lg border p-4"
              key={member.userId}
            >
              <div>
                <p className="font-medium">{member.email}</p>
                <p className="mt-1 text-sm text-zinc-600">
                  {member.role.replaceAll("_", " ")} · {member.status}
                </p>
              </div>
              {role === "super_admin" && member.role !== "super_admin" ? (
                <button
                  className="rounded border px-3 py-2 text-sm disabled:opacity-60"
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void updateMember(
                      member,
                      member.status === "active" ? "suspended" : "active",
                    )
                  }
                >
                  {member.status === "active" ? "Suspend access" : "Restore access"}
                </button>
              ) : null}
            </article>
          ))}
          {!members.length ? (
            <p className="rounded border border-dashed p-5 text-sm text-zinc-600">
              No staff accounts are available.
            </p>
          ) : null}
        </div>
      </section>
      {message ? (
        <p className="mt-5 rounded border p-3 text-sm" role="status">
          {message}
        </p>
      ) : null}
    </main>
  );
}

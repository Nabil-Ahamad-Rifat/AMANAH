import { notFound } from "next/navigation";
import { AcceptInvitation } from "@/components/auth/AcceptInvitation";

export const metadata = {
  title: "Staff invitation | AMANAH",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type InvitePageProps = {
  searchParams: Promise<{ token?: string }>;
};

export default async function InvitePage({ searchParams }: InvitePageProps) {
  const { token } = await searchParams;
  if (!token || token.length < 32 || token.length > 128) notFound();
  return <AcceptInvitation token={token} />;
}

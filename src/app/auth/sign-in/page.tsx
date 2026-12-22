import { SignInForm } from "@/components/auth/SignInForm";

type SignInPageProps = {
  searchParams: Promise<{ audience?: string; next?: string }>;
};

export default async function SignInPage({ searchParams }: SignInPageProps) {
  const params = await searchParams;
  const audience = params.audience === "staff" ? "staff" : "customer";
  const redirectTo =
    params.next?.startsWith("/") && !params.next.startsWith("//")
      ? params.next
      : undefined;
  return <SignInForm audience={audience} redirectTo={redirectTo} />;
}

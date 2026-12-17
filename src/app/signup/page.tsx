import "@/app/app-styles";
import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AuthForm } from "@/components/auth-form";
import { AuthStatus } from "@/components/auth-status";
import { getServerAuthState } from "@/lib/supabase/server";
import { parseSignupPlan } from "@/lib/signup-plan";

export const metadata: Metadata = { title: "Create your account · Budyetti" };

export default function SignupPage({ searchParams }: PageProps<"/signup">) {
  return (
    <Suspense fallback={<main className="loading-screen">Loading sign-up…</main>}>
      <SignupRoute searchParams={searchParams} />
    </Suspense>
  );
}

async function SignupRoute({ searchParams }: Pick<PageProps<"/signup">, "searchParams">) {
  await connection();
  const authState = await getServerAuthState();
  if (authState.status === "authenticated" || authState.status === "session-present") redirect("/dashboard");
  if (authState.status === "error" && authState.reason !== "verification") {
    return <AuthStatus message="Budyetti isn't available right now. Please try again later." retryHref="/signup" />;
  }
  return <AuthForm initialMode="sign-up" plan={parseSignupPlan(await searchParams)} />;
}

import "@/app/app-styles";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { AuthForm } from "@/components/auth-form";
import { AuthStatus } from "@/components/auth-status";
import { getServerAuthState } from "@/lib/supabase/server";

export default function AuthPage() {
  return (
    <Suspense fallback={<main className="loading-screen">Loading sign-in…</main>}>
      <AuthPageRoute />
    </Suspense>
  );
}

async function AuthPageRoute() {
  await connection();
  const authState = await getServerAuthState();

  if (authState.status === "authenticated" || authState.status === "session-present") {
    redirect("/dashboard");
  }
  if (authState.status === "error") {
    if (authState.reason === "verification") {
      return (
        <AuthForm initialError="We couldn't verify your existing session. Sign in again to continue." />
      );
    }

    return (
      <AuthStatus
        message="Budyetti isn't available right now. Please try again later."
        retryHref="/auth"
      />
    );
  }

  return <AuthForm />;
}

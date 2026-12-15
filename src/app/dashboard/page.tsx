import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Dashboard } from "@/components/dashboard";
import { AuthStatus } from "@/components/auth-status";
import { getServerAuthState } from "@/lib/supabase/server";

export default function Home() {
  return (
    <Suspense fallback={<main className="loading-screen">Loading Budyetti…</main>}>
      <DashboardRoute />
    </Suspense>
  );
}

async function DashboardRoute() {
  await connection();
  const currentDate = new Date().toISOString().slice(0, 10);
  const authState = await getServerAuthState();
  if (authState.status === "unconfigured") {
    return <Dashboard previewMode currentDate={currentDate} />;
  }
  if (authState.status === "error") {
    return (
      <AuthStatus
        message={authState.reason === "configuration"
          ? "Supabase must be configured with a valid HTTPS URL and public key."
          : "We couldn't verify your current session. Try again, or sign in if the problem continues."}
        retryHref="/"
        actionLabel="Try again"
      />
    );
  }
  if (authState.status === "unauthenticated") redirect("/auth");
  if (authState.status === "session-present") {
    return <Dashboard currentDate={currentDate} />;
  }
  return <Dashboard userEmail={authState.user.email ?? ""} currentDate={currentDate} />;
}

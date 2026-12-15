import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Dashboard, type DashboardTab } from "@/components/dashboard";
import { AuthStatus } from "@/components/auth-status";
import { getServerAuthState } from "@/lib/supabase/server";

export async function DashboardRoute({
  initialTab = "overview",
  retryHref = "/dashboard",
}: {
  initialTab?: DashboardTab;
  retryHref?: string;
}) {
  await connection();
  const currentDate = new Date().toISOString().slice(0, 10);
  const authState = await getServerAuthState();
  if (authState.status === "unconfigured") {
    return <Dashboard previewMode currentDate={currentDate} initialTab={initialTab} />;
  }
  if (authState.status === "error") {
    return (
      <AuthStatus
        message={authState.reason === "configuration"
          ? "Supabase must be configured with a valid HTTPS URL and public key."
          : "We couldn't verify your current session. Try again, or sign in if the problem continues."}
        retryHref={retryHref}
        actionLabel="Try again"
      />
    );
  }
  if (authState.status === "unauthenticated") redirect("/auth");
  if (authState.status === "session-present") {
    return <Dashboard currentDate={currentDate} initialTab={initialTab} />;
  }
  return <Dashboard userEmail={authState.user.email ?? ""} currentDate={currentDate} initialTab={initialTab} />;
}
